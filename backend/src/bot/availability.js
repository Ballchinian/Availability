import { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, StringSelectMenuOptionBuilder } from 'discord.js';
import { getPlan, getPlanByThread, getOpenPlansForUser, getCollectingPlansForUser, confirmParticipant } from '../db/plans/index.js';
import { getGuildConfig } from '../db/guilds.js';
import { getAvailabilityInRange, replaceAvailabilityInRange } from '../db/availability.js';
import { addAnswered, getPlanningPrefs } from '../db/users.js';
import { answersMoved, joinPlan, setDayReply, cardFor, datesButton, answersButton } from './plans/index.js';
import { replyAlone } from './private.js';
import { planUrl } from './util.js';
import { allowedDaysInRange, formatDay, formatDate, shiftDate, weekdayOf } from '../lib/dates.js';
import { answersOn, coverageOf, daysToFill, joinsInThread, savedText } from '../lib/coverage.js';
import { PLAN_FULL } from '../lib/limits.js';
import { todayIn } from '../lib/zones.js';

//Discord takes at most 25 options in a select
const DAYS_PER_PAGE = 7;

const mondayOf = (date) => shiftDate(date, -((weekdayOf(date) + 6) % 7));

export function dayPages(plan, today = todayIn(plan.timeZone)) {
    const from = plan.dateRange.start > today ? plan.dateRange.start : today;
    const days = allowedDaysInRange(from, plan.dateRange.end, plan.allowedWeekdays || null);
    const weeks = new Map();
    for (const day of days) weeks.set(mondayOf(day), [...(weeks.get(mondayOf(day)) || []), day]);

    const pages = [];
    for (const week of weeks.values()) {
        const page = pages.at(-1);
        if (plan.allowedWeekdays && page && page.length + week.length <= DAYS_PER_PAGE) page.push(...week);
        else pages.push([...week]);
    }
    return pages;
}

const askedAbout = ({ dateRange, allowedWeekdays }) => [dateRange.start, dateRange.end, (allowedWeekdays || []).join('')].join('|');

function pageText(plan, pages, at, ticked, note) {
    const place = pages.length > 1 && `${plan.allowedWeekdays ? 'Page' : 'Week'} ${at + 1} of ${pages.length}`;
    const count = `${ticked} day${ticked === 1 ? '' : 's'} ticked so far`;
    return [`**${plan.name}**`, 'Which days are you free?', [place, count].filter(Boolean).join(' · '), note && `\n${note}`].filter(Boolean).join('\n');
}

function pageComponents(plan, pages, at, hoursOn) {
    const page = pages[at];
    const idFor = (step) => `free|${step}|${plan.planId}|${page.at(-1)}|${askedAbout(plan)}`;
    const press = (step, label, style = ButtonStyle.Secondary) =>
        new ButtonBuilder().setCustomId(idFor(step)).setLabel(label).setStyle(style);

    const list = new StringSelectMenuBuilder()
        .setCustomId(idFor('day'))
        .setPlaceholder(page.length > 1 ? `${formatDay(page[0])} to ${formatDay(page.at(-1))}` : formatDay(page[0]))
        .setMinValues(0)
        .setMaxValues(page.length)
        .addOptions(page.map((date) => {
            const option = new StringSelectMenuOptionBuilder().setLabel(formatDay(date)).setValue(date).setDefault(hoursOn.has(date));
            return hoursOn.get(date)?.length ? option.setDescription('Has hours set') : option;
        }));

    const allTicked = page.every((date) => hoursOn.has(date));
    const buttons = [
        pages.length > 1 && press('back', 'Back').setDisabled(at === 0),
        pages.length > 1 && press('next', 'Next', ButtonStyle.Primary).setDisabled(at === pages.length - 1),
        allTicked ? press('clear', 'Clear all') : press('all', 'Tick all'),
        press('done', 'Done', ButtonStyle.Success)
    ].filter(Boolean);
    const website = new ButtonBuilder().setLabel('Use the calendar').setStyle(ButtonStyle.Link).setURL(planUrl(plan.planId));

    return [[list], buttons, [website]].map((row) => new ActionRowBuilder().addComponents(row));
}

async function hoursBetween(userId, days) {
    const rows = await getAvailabilityInRange(userId, days[0], days.at(-1));
    return new Map(rows.filter((r) => days.includes(r.date)).map((r) => [r.date, r.hours || []]));
}

async function firstToFill(plan, userId, pages) {
    const prefs = await getPlanningPrefs([userId]);
    const [next] = daysToFill(answersOn(plan, prefs[userId], plan.participants.find((p) => p.userId === userId)));
    return Math.max(0, pages.findIndex((page) => page.includes(next)));
}

async function pickerPayload(plan, userId, { at = null, note = '' } = {}) {
    const pages = dayPages(plan);
    const [open, hoursOn] = await Promise.all([at ?? firstToFill(plan, userId, pages), hoursBetween(userId, pages.flat())]);
    return { content: pageText(plan, pages, open, hoursOn.size, note), components: pageComponents(plan, pages, open, hoursOn) };
}

async function usablePlan(interaction, planId) {
    const plan = await getPlan(planId);
    if (!plan) return { error: 'That plan is no longer around.' };
    const me = plan.participants.find((p) => p.userId === interaction.user.id);
    if (plan.status === 'cancelled') return { plan, me, error: 'That plan was called off, so there is nothing to fill in.' };
    if (plan.status === 'interest') return { plan, me, error: `"${plan.name}" has no dates to fill in yet.` };
    const canJoin = joinsInThread(plan) && interaction.inGuild();
    if (!me && !canJoin) return { error: 'You are not on the guest list for that plan.' };
    if (plan.chosenDate) return { plan, me, error: `"${plan.name}" is set for ${formatDate(plan.chosenDate)} now, so there are no dates to fill in.` };
    if (!dayPages(plan).length) return { plan, me, error: 'That plan has no days left to ask about.' };
    return { plan, me };
}

export async function handleFree(interaction) {
    if (!interaction.inGuild()) {
        return replyAlone(interaction, { content: 'Run this inside a server, not in a DM.' });
    }

    const cfg = await getGuildConfig(interaction.guildId);
    if (!cfg?.setupComplete) {
        return replyAlone(interaction, { content: 'Run /setup first.' });
    }

    const here = await getPlanByThread(interaction.channelId);
    if (here?.chosenDate) return replyAlone(interaction, setDayReply(here, interaction.user.id));
    if (here) {
        const { plan, error } = await usablePlan(interaction, here.planId);
        if (error) return replyAlone(interaction, { content: error });
        return replyAlone(interaction, await pickerPayload(plan, interaction.user.id));
    }

    const plans = (await getOpenPlansForUser(interaction.guildId, interaction.user.id)).filter((p) => dayPages(p).length);
    if (!plans.length) {
        return replyAlone(interaction, { content: 'You are not in any open plans here right now.' });
    }
    if (plans.length === 1) {
        return replyAlone(interaction, await pickerPayload(plans[0], interaction.user.id));
    }

    const select = new StringSelectMenuBuilder()
        .setCustomId('free|plan')
        .setPlaceholder('Which plan?')
        .addOptions(
            //Discord takes 25 options at most
            plans.slice(0, 25).map((p) => new StringSelectMenuOptionBuilder().setLabel(p.name.slice(0, 100)).setValue(p.planId))
        );

    return replyAlone(interaction, {
        content: 'You are in a few plans here. Which one are you filling in?',
        components: [new ActionRowBuilder().addComponents(select)]
    });
}

const MOVED = 'The dates on this plan changed since this list was opened, so I saved nothing. Here they are as they are now.';

async function saveTicks(userId, page, ticked) {
    const hoursOn = await hoursBetween(userId, page);
    const days = page.filter((date) => ticked.includes(date)).map((date) => ({ date, hours: hoursOn.get(date) || [] }));
    await replaceAvailabilityInRange(userId, page[0], page.at(-1), days, page);
}

async function clearPage(userId, page) {
    const hoursOn = await hoursBetween(userId, page);
    const kept = page.filter((date) => hoursOn.get(date)?.length);
    await saveTicks(userId, page, kept);
    if (!kept.length) return '';
    const it = kept.length === 1 ? 'it' : 'them';
    return `I left ${kept.map(formatDay).join(', ')} ticked, since you set hours for ${it}. Untick ${it} in the list to clear ${it}.`;
}

const answerPage = (userId, plan, page) =>
    addAnswered(userId, { start: page[0], end: page.at(-1), allowedWeekdays: plan.allowedWeekdays || null });

async function finish(interaction, plan, page) {
    const userId = interaction.user.id;
    const onPlan = plan.participants.some((p) => p.userId === userId);
    if (!onPlan && !(await joinPlan(plan, userId, interaction.member?.displayName))) {
        return interaction.update({ content: PLAN_FULL, components: [] });
    }
    await answerPage(userId, plan, page);
    const updated = await confirmParticipant(plan.planId, userId);
    const me = updated.participants.find((p) => p.userId === userId);

    if (interaction.inGuild()) {
        const [prefs, ticked] = await Promise.all([getPlanningPrefs([userId]), hoursBetween(userId, dayPages(updated).flat())]);
        const { daysLeft } = coverageOf(answersOn(updated, prefs[userId], me));
        const left = daysLeft ? ` You still have ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} to fill in.` : '';
        const next = [daysLeft && datesButton(updated), answersButton(updated)].filter(Boolean);
        await interaction.update({ content: `${savedText(ticked.size)}${left}`, components: [new ActionRowBuilder().addComponents(next)] });
    } else {
        await interaction.update(await cardFor(updated, me));
    }

    const theirs = await getCollectingPlansForUser(userId).catch(() => []);
    answersMoved(userId, [...new Set([plan.planId, ...theirs.map((p) => p.planId)])]);
}

async function pressOnPage(interaction, plan, step, [last, ...drawnFor]) {
    const userId = interaction.user.id;
    const pages = dayPages(plan);
    const at = drawnFor.join('|') === askedAbout(plan) ? pages.findIndex((page) => page.at(-1) === last) : -1;
    if (at < 0) return interaction.update(await pickerPayload(plan, userId, { note: MOVED }));

    const page = pages[at];
    if (step === 'done') return finish(interaction, plan, page);

    let note = '';
    if (step === 'day') await saveTicks(userId, page, interaction.values);
    if (step === 'all') await saveTicks(userId, page, page);
    if (step === 'clear') note = await clearPage(userId, page);
    if (step === 'next') await answerPage(userId, plan, page);

    const to = { next: at + 1, back: at - 1 }[step] ?? at;
    return interaction.update(await pickerPayload(plan, userId, { at: Math.min(Math.max(to, 0), pages.length - 1), note }));
}

export async function handleFreeComponent(interaction) {
    const [, step, id, ...drawn] = interaction.customId.split('|');
    const { plan, me, error } = await usablePlan(interaction, step === 'plan' ? interaction.values[0] : id);

    //In the thread this button sits on the post everyone sees, so the list goes in a reply only they see
    if (step === 'open' && interaction.inGuild()) {
        const payload = error ? { content: error } : await pickerPayload(plan, interaction.user.id);
        return replyAlone(interaction, payload);
    }
    if (error) return interaction.update(me && !interaction.inGuild() ? await cardFor(plan, me) : { content: error, components: [] });
    if (step === 'open' || step === 'plan') return interaction.update(await pickerPayload(plan, interaction.user.id));
    return pressOnPage(interaction, plan, step, drawn);
}
