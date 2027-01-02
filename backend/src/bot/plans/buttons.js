import { MessageFlags, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, LabelBuilder, TextInputBuilder, TextInputStyle } from 'discord.js';
import { client } from '../client.js';
import { getPlan, recordVote, addParticipants, setPlanCards, setIn } from '../../db/plans/index.js';
import { getAvailabilityInRange, blockDay, setDayFree } from '../../db/availability.js';
import { getPlanningPrefs } from '../../db/users.js';
import { realMembers } from '../../lib/members.js';
import { formatDate } from '../../lib/dates.js';
import { inOf, joinsInThread } from '../../lib/coverage.js';
import { PLAN_FULL } from '../../lib/limits.js';
import { safeZone, planInstant, instantToWall, dayHasPassed } from '../../lib/zones.js';
import { whenLine, roundOf, probeRow, effectiveVote, planCard } from './cards.js';
import { cardFor, retireCard, memberName, syncPlanCards } from './send.js';
import { refreshOpener } from './thread.js';
import { announceJoin } from './announce.js';
import { joinPlan } from './join.js';
import { notifyHostsAllYes, notifyHostsVoteNo } from './hosts.js';

export async function handleJoin(interaction) {
    const [, choice, planId] = interaction.customId.split('|');
    const me = await joinable(interaction, await getPlan(planId));
    if (!me) return;
    if (choice === 'no') return interaction.showModal(notForMeBox(planId));
    await answerJoin(interaction, me, true, null);
}

export async function handleJoinModal(interaction) {
    const me = await joinable(interaction, await getPlan(interaction.customId.split('|')[1]));
    if (!me) return;
    await answerJoin(interaction, me, false, (interaction.fields.getTextInputValue('reason') || '').trim().slice(0, 200) || null);
}

export async function handleDrop(interaction) {
    const planId = interaction.customId.split('|')[1];
    if (await joinable(interaction, await getPlan(planId))) return interaction.showModal(notForMeBox(planId));
}

const notForMeBox = (planId) => reasonModal(`joinmodal|${planId}`, 'Not for me', 'Why not? (optional)');

async function joinable(interaction, plan) {
    if (!plan) {
        await interaction.update({ content: 'That plan is no longer around.', components: [] });
        return null;
    }
    const me = plan.participants.find((p) => p.userId === interaction.user.id);
    if (!me) {
        await interaction.update({ content: `You are not on "${plan.name}" anymore.`, components: [] });
        return null;
    }
    if (await answeredOldCard(interaction, plan)) return null;
    if (plan.status !== 'collecting') {
        await interaction.update(await cardFor(plan, me));
        return null;
    }
    return { plan, p: me };
}

async function answerJoin(interaction, { plan, p }, value, reason) {
    const updated = await setIn(plan.planId, p.userId, value, reason);
    const now = updated.participants.find((q) => q.userId === p.userId) || { ...p, in: value };
    await interaction.update(await cardFor(updated, now));
    await announceJoin(updated, p.userId, inOf(p), reason, { card: false });
}

function reasonModal(customId, title, question) {
    return new ModalBuilder()
        .setCustomId(customId)
        .setTitle(title)
        .addLabelComponents(
            new LabelBuilder()
                .setLabel(question)
                .setDescription('Only whoever runs the plan sees this.')
                .setTextInputComponent(
                    new TextInputBuilder().setCustomId('reason').setStyle(TextInputStyle.Short).setMaxLength(200).setRequired(false)
                )
        );
}

export async function handleUndrop(interaction) {
    const planId = interaction.customId.split('|')[1];
    const plan = await getPlan(planId);
    if (!plan) {
        return interaction.update({ content: 'That plan is no longer around.', components: [] });
    }
    if (plan.status === 'cancelled') {
        return interaction.update({ content: `"${plan.name}" was called off, so there is nothing to rejoin.`, components: [] });
    }
    if (dayHasPassed(plan)) {
        return interaction.update({ content: `"${plan.name}" was on ${formatDate(plan.chosenDate)}, so there is nothing to rejoin.`, components: [] });
    }
    const onPlan = plan.participants.find((p) => p.userId === interaction.user.id);
    if (!onPlan) {
        const guild = await client.guilds.fetch(plan.guildId).catch(() => null);
        if (!guild || !(await realMembers(guild, [interaction.user.id])).length) {
            return interaction.update({ content: `You are not in the server "${plan.name}" is in anymore, so I cannot put you back on it.`, components: [] });
        }
        await addParticipants(planId, [interaction.user.id], { id: interaction.user.id, name: await memberName(plan.guildId, interaction.user.id) });
    }

    const updated = await setIn(planId, interaction.user.id, true);
    await interaction.update(await cardFor(updated, updated.participants.find((p) => p.userId === interaction.user.id)));
    await announceJoin(updated, interaction.user.id, onPlan ? inOf(onPlan) : false, null, { card: false });
}

export async function handleVote(interaction) {
    const [, choice, planId] = interaction.customId.split('|');
    const round = roundOf(interaction.customId);
    const plan = await getPlan(planId);

    const stale = voteStale(plan, interaction.user.id, { joining: interaction.inGuild() && choice === 'yes' });
    if (stale) return respondStale(interaction, stale);
    const moved = roundMoved(plan, round);
    if (await answeredOldCard(interaction, plan, moved)) return;
    if (moved) return respondStale(interaction, moved);

    if (choice === 'no') {
        return interaction.showModal(reasonModal(`votemodal|${planId}|r${round}`, "Can't make it", 'Why not? (optional)'));
    }

    const me = plan.participants.find((p) => p.userId === interaction.user.id);
    const wasYes = me?.vote === 'yes';
    if (!me && !(await joinPlan(plan, interaction.user.id, interaction.member?.displayName))) return respondStale(interaction, PLAN_FULL);

    const updated = await recordVote(planId, interaction.user.id, 'yes');
    const offer = !interaction.inGuild() && !wasYes ? await blockOffer(updated, interaction.user.id).catch(() => null) : null;
    await ackVote(interaction, updated, 'yes', offer);
    await notifyHostsAllYes(updated).catch(() => {});
}

export async function handleVoteModal(interaction) {
    const planId = interaction.customId.split('|')[1];
    const plan = await getPlan(planId);

    const stale = voteStale(plan, interaction.user.id);
    if (stale) return respondStale(interaction, stale);
    const moved = roundMoved(plan, roundOf(interaction.customId));
    if (await answeredOldCard(interaction, plan, moved)) return;
    if (moved) return respondStale(interaction, moved);

    const reason = (interaction.fields.getTextInputValue('reason') || '').trim().slice(0, 200) || null;
    const wasNo = plan.participants.find((p) => p.userId === interaction.user.id)?.vote === 'no';

    const updated = await recordVote(planId, interaction.user.id, 'no', reason);
    await ackVote(interaction, updated, 'no');

    if (!wasNo) await notifyHostsVoteNo(updated, interaction.user.id, reason).catch(() => {});
}

function voteStale(plan, userId, { joining = false } = {}) {
    if (!plan) return 'That plan is no longer around.';
    if (plan.status === 'cancelled') return `"${plan.name}" was cancelled.`;
    if (!plan.probeActive || !plan.chosenDate) return 'That confirmation is closed now. Check the thread for the latest.';
    if (dayHasPassed(plan)) return `"${plan.name}" was on ${formatDate(plan.chosenDate)}, so that day has been and gone.`;
    const me = plan.participants.find((p) => p.userId === userId);
    if (!me && joinsInThread(plan)) return joining ? null : `You're not on "${plan.name}".`;
    if (!me) return `You are not on "${plan.name}" anymore.`;
    if (me.invited === false) return `You are not on the invite list for this date. Check the thread for the latest.`;
    return null;
}

export function setDayReply(plan, userId) {
    const stale = voteStale(plan, userId, { joining: true });
    if (stale) return { content: stale, components: [] };
    const me = plan.participants.find((p) => p.userId === userId);
    const vote = me ? effectiveVote(me) : null;
    const line = vote === 'yes' ? "You're down as coming." : vote === 'no' ? "You're down as not coming." : 'Can you make it?';
    return { content: `**${plan.name}** is set for ${whenLine(plan)}.\n${line}`, components: [probeRow(plan)] };
}

function roundMoved(plan, round) {
    if (round === (plan.round || 0)) return null;
    const day = (plan.pastVotes || []).find((d) => d.round === round)?.date;
    return day ? `That was about ${formatDate(day)}; the plan has moved.` : 'That was about an earlier day; the plan has moved.';
}

async function answeredOldCard(interaction, plan, moved = null) {
    if (interaction.inGuild() || !interaction.message) return false;
    const p = plan.participants.find((q) => q.userId === interaction.user.id);
    if (!p) return false;
    const onRecord = p.cardMessageId === interaction.message.id;
    if (!moved && (onRecord || !p.cardMessageId)) return false;

    await interaction.update(await cardFor(plan, p, { aside: moved || '' }));
    if (!onRecord) {
        await setPlanCards(plan.planId, [{ userId: p.userId, messageId: interaction.message.id }], { keepLead: true });
        if (p.cardMessageId) await retireCard(p.userId, p.cardMessageId);
    }
    return true;
}

//A DM has no ephemeral replies, so the dead buttons are replaced instead
async function respondStale(interaction, message) {
    if (interaction.inGuild()) {
        return interaction.reply({ content: message, flags: MessageFlags.Ephemeral });
    }
    return interaction.update({ content: message, components: [] });
}

//Answered before anything slow, since Discord drops a press left for three seconds
async function ackVote(interaction, plan, vote, offer = null) {
    if (interaction.inGuild()) {
        const line = vote === 'yes' ? "You're down as coming." : "You're down as not coming.";
        await interaction.reply({ content: `${line} Tap the buttons again any time to change it.`, flags: MessageFlags.Ephemeral });
        await syncPlanCards(plan, null, { only: [interaction.user.id] }).catch(() => {});
    } else {
        const me = { ...plan.participants.find((p) => p.userId === interaction.user.id), vote };
        await interaction.update(underCard(planCard(plan, me), offer));
    }
    refreshOpener(plan.planId);
}

function underCard(card, extra) {
    if (!extra) return card;
    return { content: `${card.content}\n\n${extra.line}`, components: [...card.components, extra.row] };
}

function packHours(hours) {
    return (hours || []).reduce((mask, h) => mask | (1 << h), 0);
}

function unpackHours(mask) {
    const hours = [];
    for (let h = 0; h < 24; h++) if (mask & (1 << h)) hours.push(h);
    return hours;
}

function offerOn(planId, date) {
    return {
        line: `Your calendar has you free on ${formatDate(date)}.`,
        row: new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId(`block|yes|${planId}|${date}`).setLabel('Mark me busy that day').setStyle(ButtonStyle.Primary),
            new ButtonBuilder().setCustomId(`block|no|${planId}|${date}`).setLabel('Leave my calendar').setStyle(ButtonStyle.Secondary)
        )
    };
}

function blockedOn(planId, date, mask) {
    return {
        line: `Marked ${formatDate(date)} busy in your calendar.`,
        row: new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId(`unblock|${planId}|${date}|${mask}`).setLabel('Undo').setStyle(ButtonStyle.Secondary)
        )
    };
}

//Older offers say "Yes, keep it free" on the button that marks the day busy, so a press could mean either
const EXPIRED_OFFER = { content: 'That offer has expired, so I left your calendar as it is.', components: [] };

async function theirDayFor(plan, userId) {
    const planZone = safeZone(plan.timeZone);
    const prefs = await getPlanningPrefs([userId]).catch(() => ({}));
    const zone = safeZone(prefs[userId]?.timeZone);
    if (zone === planZone) return plan.chosenDate;
    return instantToWall(zone, planInstant(planZone, plan.chosenDate, plan.chosenTime || '12:00')).date;
}

async function blockOffer(plan, userId) {
    const theirs = await theirDayFor(plan, userId);
    const free = await getAvailabilityInRange(userId, theirs, theirs);
    return free.length ? offerOn(plan.planId, theirs) : null;
}

async function currentCard(planId, userId) {
    const plan = await getPlan(planId);
    const p = plan?.participants.find((q) => q.userId === userId);
    if (!p) return { content: plan ? `You are not on "${plan.name}" anymore.` : 'That plan is no longer around.', components: [] };
    return cardFor(plan, p);
}

export async function handleBlockDay(interaction) {
    const [, choice, planId, date] = interaction.customId.split('|');
    if (!date) return interaction.update(EXPIRED_OFFER);

    let blocked = null;
    if (choice === 'yes') {
        const [day] = await getAvailabilityInRange(interaction.user.id, date, date);
        await blockDay(interaction.user.id, date);
        blocked = blockedOn(planId, date, packHours(day?.hours || []));
    }
    return interaction.update(underCard(await currentCard(planId, interaction.user.id), blocked));
}

export async function handleUnblockDay(interaction) {
    const [, planId, date, mask] = interaction.customId.split('|');
    if (!mask) return interaction.update(EXPIRED_OFFER);

    await setDayFree(interaction.user.id, date, unpackHours(Number(mask)));
    return interaction.update(underCard(await currentCard(planId, interaction.user.id), offerOn(planId, date)));
}
