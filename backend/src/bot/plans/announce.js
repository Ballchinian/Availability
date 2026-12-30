import { ActionRowBuilder } from 'discord.js';
import { client } from '../client.js';
import { reviveThread } from '../util.js';
import { markPlanCancelled, removeParticipant, addPlanEvent, setPlanCards } from '../../db/plans/index.js';
import { getGuildConfig } from '../../db/guilds.js';
import { refundAction } from '../../db/ratelimits.js';
import { announceAfter } from '../../api/announce.js';
import { fanOut } from '../../lib/fanout.js';
import { hostIdsOf } from '../../lib/hosts.js';
import { buildEditMessages, tookOffText } from '../edits.js';
import { threadName, datesButton, overviewRow, banner, whenLine, noMoreLine, probeRow, onIt, invitedOnly, planCard } from './cards.js';
import { deliver, deliverEach, sendCards, resendCards, askLines, retireCard, rewriteCard, missedBy, postMentioning, memberName, syncPlanCards } from './send.js';
import { addToThread, renameThread, updateOpener, openThread, syncPlan } from './thread.js';
import { notifyHostsIfAllIn, notifyHostsAllYes, notifyHostsVoteNo, notifyHostsOut, notifyHostsBackIn } from './hosts.js';

export function answersMoved(userId, planIds) {
    for (const planId of planIds) {
        announceAfter(planId, 'answers moved', async (plan) => {
            if (plan.status !== 'collecting') return;
            await syncPlanCards(plan, null, { only: [userId] });
            await notifyHostsIfAllIn(plan);
        });
    }
}

export async function announcePlan(plan, cfg, actorName) {
    const { guild, thread } = await openThread(plan, cfg);
    const ids = onIt(plan).map((p) => p.userId);

    const withThread = { ...plan, threadId: thread.id };
    const asks = await askLines(plan, ids);
    await sendCards(plan, ids, (id) =>
        planCard(withThread, plan.participants.find((p) => p.userId === id) || {}, {
            guildName: guild.name,
            actorName: plan.repeatedFrom ? '' : actorName,
            ask: asks[id]
        }), { actorName: plan.repeatedFrom ? '' : actorName });

    return thread;
}

export async function announceSetPlan(plan, cfg, actorName) {
    const ids = onIt(plan).map((p) => p.userId);
    await openThread(plan, cfg);

    const who = plan.repeatedFrom ? '' : actorName;
    await sendCards(plan, ids, (id) =>
        planCard(plan, plan.participants.find((p) => p.userId === id) || {}, {
            guildName: cfg.guildName,
            actorName: who
        }), { actorName: who });
}

export async function announceAddition(plan, newIds, actorName) {
    const still = new Set(plan.participants.map((p) => p.userId));
    newIds = newIds.filter((id) => still.has(id));
    if (!newIds.length) return;

    const guild = await client.guilds.fetch(plan.guildId);

    const thread = plan.threadId ? await client.channels.fetch(plan.threadId).catch(() => null) : null;
    if (thread) {
        await reviveThread(thread);
        await addToThread(thread, newIds);
        await updateOpener(plan, thread).catch(() => {});
    }

    const asks = await askLines(plan, newIds);
    await sendCards(plan, newIds, (id) =>
        planCard(plan, plan.participants.find((p) => p.userId === id) || {}, {
            guildName: guild.name,
            actorName,
            ask: asks[id]
        }), { actorName });
}

export async function announceOutcome(plan, cfg, { changed, actorName }) {
    const ids = invitedOnly(plan).map((p) => p.userId);
    if (!plan.chosenDate) return;

    await syncPlan(plan, { cfg, cards: false }).catch((err) => console.error('[plans] outcome sync failed:', err));

    const sent = await sendCards(plan, ids, (id) =>
        planCard(plan, plan.participants.find((p) => p.userId === id) || {}, {
            guildName: cfg.guildName,
            actorName,
            moved: changed
        }), { actorName, moved: changed });

    if (plan.threadId) {
        const thread = await client.channels.fetch(plan.threadId).catch(() => null);
        if (thread) {
            await reviveThread(thread);
            await postMentioning(thread, missedBy(ids, sent), {
                content: banner(changed ? 'CHANGED' : 'DAY SET') +
                    `${actorName} ${changed ? 'moved' : 'set'} **${plan.name}** ${changed ? 'to' : 'for'} ${whenLine(plan)}.\n` +
                    `Can you make it?`,
                components: [probeRow(plan)]
            });
        }
    }

    const reached = new Set(sent.map((s) => s.userId));
    const stale = plan.participants.map((p) => p.userId).filter((id) => !reached.has(id));
    if (stale.length) {
        await syncPlanCards(plan, cfg, { only: stale })
            .catch((err) => console.error('[plans] stale card sync failed:', err));
    }
}

export async function announceWhenEdit(plan, cfg, { actorName, was = {} }) {
    await syncPlan(plan, { cfg });
    if (!plan.chosenDate) return;

    const ids = invitedOnly(plan).map((p) => p.userId);
    if (!ids.length) return;

    const timeMoved = (was.time || null) !== (plan.chosenTime || null);
    const noteMoved = (was.note || null) !== (plan.chosenNote || null);

    const bits = [];
    if (timeMoved) bits.push(plan.chosenTime ? 'changed the time' : 'took the time off');
    if (noteMoved) bits.push(plan.chosenNote ? 'changed the note' : 'took the note off');
    if (!bits.length) return;

    await resendCards(plan, ids, cfg, { title: 'CHANGED', aside: `${actorName} ${bits.join(' and ')}.` });
}

async function nameOnCards(plan, lead) {
    const held = plan.participants.filter((p) => p.cardMessageId);
    await setPlanCards(plan.planId, held.map((p) => ({ userId: p.userId, messageId: p.cardMessageId })), lead);
    return { ...plan, participants: plan.participants.map((p) => ({ ...p, cardActor: lead.actorName, cardMoved: lead.moved })) };
}

async function takeOff(plan, ids, { before, line, tell, thread }) {
    const runs = new Set(hostIdsOf(plan));
    await fanOut(ids, async (id) => {
        const card = before.participants.find((p) => p.userId === id)?.cardMessageId;
        if (tell) {
            if ((await deliver(plan, id, line)) && card) await retireCard(id, card);
        } else if (card) {
            await rewriteCard(id, card, line);
        }
        if (thread && !runs.has(id)) await thread.members.remove(id).catch(() => {});
    });
}

async function changeHosts(plan, thread, removed, picked) {
    const on = new Set(plan.participants.map((p) => p.userId));
    for (const id of removed) {
        if (thread && !on.has(id)) await thread.members.remove(id).catch(() => {});
    }
    if (!picked) return;
    if (thread) await addToThread(thread, picked.to);
    await deliverEach(plan, picked.to, { content: banner('YOU RUN THIS') + picked.text, components: [overviewRow(plan)] });
}

function answerRows(plan, { day, dates }) {
    if (day) return [probeRow(plan)];
    return dates ? [new ActionRowBuilder().addComponents(datesButton(plan))] : [];
}

export async function announceEdit(plan, cfg, { before, changes, actorName, quiet = false, heard = [], owing = [] }) {
    const guildName = cfg?.guildName || '';
    const messages = buildEditMessages(before, plan, changes, { actorName, guildName, quiet, heard });
    const message = (kind) => messages.find((m) => m.kind === kind);
    const of = (type) => changes.find((c) => c.type === type);
    const on = new Set(plan.participants.map((p) => p.userId));
    const day = Boolean(of('set') || of('day'));

    const lead = day ? { actorName, moved: Boolean(before.chosenDate) } : { keepLead: true };
    const current = day ? await nameOnCards(plan, lead) : plan;

    const thread = plan.threadId ? await client.channels.fetch(plan.threadId).catch(() => null) : null;
    if (thread) {
        await reviveThread(thread);
        await updateOpener(current, thread).catch(() => {});
    }

    await takeOff(current, (of('removed')?.ids || []).filter((id) => !on.has(id)), {
        before,
        line: { content: tookOffText(actorName, before, guildName ? ` in ${guildName}` : ''), components: [] },
        tell: Boolean(message('took off')),
        thread
    });

    await changeHosts(current, thread, of('hosts')?.removed || [], message('picked'));

    const added = (of('added')?.ids || []).filter((id) => on.has(id));
    if (added.length) await announceAddition(current, added, actorName);

    const card = message('card');
    const sent = await sendChanged(current, (card?.to || []).filter((id) => on.has(id)), { guildName, aside: card?.text, lead });
    const reached = new Set([...sent.map((s) => s.userId), ...added]);

    const post = message('post');
    if (post && thread) {
        await postMentioning(thread, owing.filter((id) => on.has(id) && !reached.has(id)), {
            content: post.text,
            components: answerRows(current, { day, dates: Boolean(of('collect') || of('window')) })
        });
    }

    await syncPlanCards(current, cfg, { only: current.participants.map((p) => p.userId).filter((id) => !reached.has(id)) })
        .catch((err) => console.error('[plans] edit card sync failed:', err));

    if (thread) renameThread(thread, threadName(current));
    await notifyHostsIfAllIn(current).catch(() => {});
    await notifyHostsAllYes(current).catch(() => {});
}

async function sendChanged(plan, ids, { guildName, aside, lead }) {
    const asks = await askLines(plan, ids);
    if (!ids.length) return [];
    return sendCards(plan, ids, (id) =>
        planCard(plan, plan.participants.find((p) => p.userId === id), { guildName, actorName: '', title: 'CHANGED', aside, ask: asks[id] }), lead);
}

export async function cancelPlan(plan, actorId, actorName) {
    if (!(await markPlanCancelled(plan.planId))) return false;
    await refundAction(plan.createdBy, plan.guildId, 'create', plan.createdAt);
    await addPlanEvent(plan.planId, { type: 'cancelled', by: actorId, byName: actorName }).catch(() => {});
    await announceAfter(plan.planId, 'cancel announce', (current) => announceCancel(current, actorName), { cancel: true });
    return true;
}

export async function announceCancel(plan, actorName) {
    await syncPlan(plan).catch((err) => console.error('[plans] cancel sync failed:', err));

    const ids = onIt(plan).map((p) => p.userId);
    const cfg = await getGuildConfig(plan.guildId).catch(() => null);
    const sent = await resendCards(plan, ids, cfg, { actorName });

    if (plan.threadId) {
        const thread = await client.channels.fetch(plan.threadId).catch(() => null);
        if (thread) {
            await reviveThread(thread);
            await postMentioning(thread, missedBy(ids, sent), {
                content: banner('CALLED OFF') + `${actorName} called off **${plan.name}**.${noMoreLine(plan)} Nothing more to fill in.`
            });
        }
    }
}

export async function leavePlan(plan, userId, actorName) {
    await afterLeaving(await dropOut(plan, userId, actorName));
}

async function dropOut(plan, userId, actorName) {
    const updated = await removeParticipant(plan.planId, userId, { id: userId, name: actorName || '' });
    await addPlanEvent(plan.planId, { type: 'left', by: userId, byName: actorName || '' }).catch(() => {});
    return updated;
}

export async function afterLeaving(updated) {
    await updateOpener(updated).catch(() => {});

    await notifyHostsIfAllIn(updated).catch(() => {});
    await notifyHostsAllYes(updated).catch(() => {});
}

export async function applyAttendanceMove(plan, status, userId, actorName = '', { rewrite = false } = {}) {
    const reached = status === 'invite' ? await sendInvite(plan, userId, actorName) : null;
    await updateOpener(plan).catch(() => {});
    if (rewrite) await syncPlanCards(plan, null, { only: [userId] }).catch(() => {});
    if (status === 'coming') await notifyHostsAllYes(plan).catch(() => {});
    return reached;
}

async function sendInvite(plan, userId, actorName) {
    const p = plan.participants.find((q) => q.userId === userId);
    if (!p || p.invited === false) return false;
    const cfg = await getGuildConfig(plan.guildId).catch(() => null);
    const card = planCard(plan, p, { guildName: cfg?.guildName || '', actorName: '', title: 'INVITED', aside: actorName ? `${actorName} invited you.` : '' });
    const sent = await sendCards(plan, [userId], card, { actorName: '' });
    return sent.length > 0;
}

export async function announceJoin(plan, userId, was, reason = null, { card = true } = {}) {
    const p = plan.participants.find((q) => q.userId === userId);
    if (!p) return { told: [], missed: [] };
    if (card) await syncPlanCards(plan, null, { only: [userId] }).catch(() => {});

    let heard = { told: [], missed: [] };
    const out = p.in === false && was !== false;
    const back = p.in === true && was === false;
    if (out || back) {
        const byName = await memberName(plan.guildId, userId, '');
        await addPlanEvent(plan.planId, { type: out ? 'left' : 'rejoined', by: userId, byName }).catch(() => {});
    }
    if (out) heard = await notifyHostsOut(plan, userId, reason).catch(() => heard);
    if (back) await notifyHostsBackIn(plan, userId).catch(() => {});
    await notifyHostsIfAllIn(plan).catch(() => {});
    return heard;
}

export async function announceVote(plan, userId, was, reason = null) {
    const p = plan.participants.find((q) => q.userId === userId);
    if (!p) return { told: [], missed: [] };
    await updateOpener(plan).catch(() => {});
    await syncPlanCards(plan, null, { only: [userId] }).catch(() => {});

    const nobody = { told: [], missed: [] };
    if (p.vote === 'no' && was !== 'no') return notifyHostsVoteNo(plan, userId, reason).catch(() => nobody);
    if (p.vote === 'yes') await notifyHostsAllYes(plan).catch(() => {});
    return nobody;
}
