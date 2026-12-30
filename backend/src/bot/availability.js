import { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, StringSelectMenuOptionBuilder, MessageFlags } from 'discord.js';
import { getPlan, getPlanByThread, getOpenPlansForUser, getCollectingPlansForUser, confirmParticipant } from '../db/plans/index.js';
import { getGuildConfig } from '../db/guilds.js';
import { getAvailabilityInRange, replaceAvailabilityInRange } from '../db/availability.js';
import { addAnswered } from '../db/users.js';
import { answersMoved, setDayReply } from './plans/index.js';
import { planUrl } from './util.js';
import { allowedDaysInRange, formatDay, formatDate } from '../lib/dates.js';
import { todayIn } from '../lib/zones.js';

//Discord's caps: 25 options in a select, 5 rows on a message
const PER_SELECT = 25;
const MAX_SELECTS = 4;
const MAX_DAYS = PER_SELECT * MAX_SELECTS;

export function dayChunks(plan, today = todayIn(plan.timeZone)) {
    const from = plan.dateRange.start > today ? plan.dateRange.start : today;
    const days = allowedDaysInRange(from, plan.dateRange.end, plan.allowedWeekdays || null);
    const shown = days.slice(0, MAX_DAYS);
    const chunks = [];
    for (let at = 0; at < shown.length; at += PER_SELECT) chunks.push(shown.slice(at, at + PER_SELECT));
    return { chunks, total: days.length, cut: days.length - shown.length };
}

export function pickerText(plan, freeCount, shownCount, cut) {
    const lines = [
        `**${plan.name}**`,
        `Tick the days you are free. Each list saves as you close it, so there is nothing to submit.`,
        `You are down as free on **${freeCount}** of the ${shownCount} day${shownCount === 1 ? '' : 's'} this plan asks about.`
    ];
    lines.push(cut > 0 ? `The first ${shownCount} days are here, and the other ${cut} are on the page.` : 'These mark whole days. Hours go on the page.');
    return lines.join('\n');
}

export function pickerComponents(plan, chunks, freeSet) {
    const every = chunks.flat();
    const span = `${every[0]}|${every[every.length - 1]}`;
    const rows = chunks.map((chunk, index) => {
        const options = chunk.map((date) =>
            new StringSelectMenuOptionBuilder().setLabel(formatDay(date)).setValue(date).setDefault(freeSet.has(date))
        );
        const select = new StringSelectMenuBuilder()
            .setCustomId(`free|day|${plan.planId}|${index}|${chunk[0]}|${chunk[chunk.length - 1]}`)
            .setPlaceholder(`${formatDay(chunk[0])} to ${formatDay(chunk[chunk.length - 1])}`)
            .setMinValues(0)
            .setMaxValues(options.length)
            .addOptions(options);
        return new ActionRowBuilder().addComponents(select);
    });

    const buttons = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`free|all|${plan.planId}|${span}`).setLabel('Free every day').setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`free|none|${plan.planId}|${span}`).setLabel('Free on none of them').setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setLabel('Add my dates').setStyle(ButtonStyle.Link).setURL(planUrl(plan.planId))
    );

    return [...rows, buttons];
}

//Discord refuses an ephemeral flag on an edit, so only the first send carries one
async function pickerPayload(plan, userId, note = '') {
    const { chunks, cut } = dayChunks(plan);
    const shown = chunks.flat();
    const rows = await getAvailabilityInRange(userId, shown[0], shown[shown.length - 1]);
    const freeSet = new Set(rows.map((r) => r.date));
    const freeCount = shown.filter((d) => freeSet.has(d)).length;

    return {
        content: (note ? `${note}

` : '') + pickerText(plan, freeCount, shown.length, cut),
        components: pickerComponents(plan, chunks, freeSet)
    };
}

async function usablePlan(interaction, planId) {
    const plan = await getPlan(planId);
    if (!plan) return { error: 'That plan is no longer around.' };
    if (plan.status === 'cancelled') return { error: 'That plan was called off, so there is nothing to fill in.' };
    if (!plan.participants.some((p) => p.userId === interaction.user.id)) {
        return { error: 'You are not on the guest list for that plan.' };
    }
    if (plan.chosenDate) return { error: `"${plan.name}" is set for ${formatDate(plan.chosenDate)} now, so there are no dates to fill in.` };
    if (!dayChunks(plan).chunks.length) return { error: 'That plan has no days left to ask about.' };
    return { plan };
}

async function saveDays(userId, plan, dates, answering) {
    const picked = dates.filter((d) => answering.includes(d));
    const first = answering[0];
    const last = answering[answering.length - 1];
    const hours = new Map((await getAvailabilityInRange(userId, first, last)).map((r) => [r.date, r.hours]));
    await replaceAvailabilityInRange(userId, first, last, picked.map((date) => ({ date, hours: hours.get(date) || [] })), answering);
    await addAnswered(userId, { start: first, end: last, allowedWeekdays: plan.allowedWeekdays || null });

    return confirmParticipant(plan.planId, userId);
}

export async function handleFree(interaction) {
    if (!interaction.inGuild()) {
        return interaction.reply({ content: 'Run this inside a server, not in a DM.', flags: MessageFlags.Ephemeral });
    }

    const cfg = await getGuildConfig(interaction.guildId);
    if (!cfg?.setupComplete) {
        return interaction.reply({ content: 'Run /setup first.', flags: MessageFlags.Ephemeral });
    }

    const here = await getPlanByThread(interaction.channelId);
    if (here?.chosenDate) return interaction.reply({ ...setDayReply(here, interaction.user.id), flags: MessageFlags.Ephemeral });
    if (here) {
        const { plan, error } = await usablePlan(interaction, here.planId);
        if (error) return interaction.reply({ content: error, flags: MessageFlags.Ephemeral });
        return interaction.reply({ ...(await pickerPayload(plan, interaction.user.id)), flags: MessageFlags.Ephemeral });
    }

    const plans = (await getOpenPlansForUser(interaction.guildId, interaction.user.id)).filter((p) => dayChunks(p).chunks.length);
    if (!plans.length) {
        return interaction.reply({ content: 'You are not in any open plans here right now.', flags: MessageFlags.Ephemeral });
    }
    if (plans.length === 1) {
        return interaction.reply({ ...(await pickerPayload(plans[0], interaction.user.id)), flags: MessageFlags.Ephemeral });
    }

    const select = new StringSelectMenuBuilder()
        .setCustomId('free|plan')
        .setPlaceholder('Which plan?')
        .addOptions(
            //Discord takes 25 options at most
            plans.slice(0, 25).map((p) => new StringSelectMenuOptionBuilder().setLabel(p.name.slice(0, 100)).setValue(p.planId))
        );

    return interaction.reply({
        content: 'You are in a few plans here. Which one are you filling in?',
        components: [new ActionRowBuilder().addComponents(select)],
        flags: MessageFlags.Ephemeral
    });
}

const MOVED = 'The dates on this plan changed since this list was opened, so I saved nothing. Here they are as they are now.';

function sameDays(days, first, last) {
    return days.length > 0 && days[0] === first && days[days.length - 1] === last;
}

export async function handleFreeComponent(interaction) {
    const [, step, planId, ...rest] = interaction.customId.split('|');

    if (step === 'plan') {
        const { plan, error } = await usablePlan(interaction, interaction.values[0]);
        if (error) return interaction.update({ content: error, components: [] });
        return interaction.update(await pickerPayload(plan, interaction.user.id));
    }

    const { plan, error } = await usablePlan(interaction, planId);
    if (error) return interaction.update({ content: error, components: [] });

    const { chunks } = dayChunks(plan);
    let saved = false;

    if (step === 'day') {
        const [index, first, last] = rest;
        const chunk = chunks[Number(index)];
        if (!chunk || !sameDays(chunk, first, last)) return interaction.update(await pickerPayload(plan, interaction.user.id, MOVED));
        saved = await saveDays(interaction.user.id, plan, interaction.values, chunk);
    } else if (step === 'all' || step === 'none') {
        const [first, last] = rest;
        const every = chunks.flat();
        if (!sameDays(every, first, last)) return interaction.update(await pickerPayload(plan, interaction.user.id, MOVED));
        saved = await saveDays(interaction.user.id, plan, step === 'all' ? every : [], every);
    }

    await interaction.update(await pickerPayload(plan, interaction.user.id));
    if (saved) {
        const theirs = await getCollectingPlansForUser(interaction.user.id).catch(() => []);
        answersMoved(interaction.user.id, [...new Set([plan.planId, ...theirs.map((p) => p.planId)])]);
    }
}
