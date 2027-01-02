import { ChannelType, MessageFlags } from 'discord.js';
import { client } from '../client.js';
import { createThread, reviveThread, pinMessage } from '../util.js';
import { getPlanningPrefs } from '../../db/users.js';
import { setPlanThread, setPlanOpener, forgetProbeMessage } from '../../db/plans/index.js';
import { fanOut } from '../../lib/fanout.js';
import { hostIdsOf } from '../../lib/hosts.js';
import { namesFor } from '../../lib/members.js';
import { announceAfter } from '../../api/announce.js';
import { threadName } from './cards.js';
import { answerLists, opener } from './opener.js';
import { postMentioning, syncPlanCards } from './send.js';

export async function addToThread(thread, ids) {
    await fanOut(ids, (id) => thread.members.add(id).catch(() => {}));
}

export function threadPeople(plan) {
    return [...new Set([...plan.participants.map((p) => p.userId), ...hostIdsOf(plan)])];
}

export async function addToPlanThread(plan, userId) {
    const thread = plan.threadId ? await client.channels.fetch(plan.threadId).catch(() => null) : null;
    if (!thread) return;
    await reviveThread(thread);
    await addToThread(thread, [userId]);
}

//Never awaited: Discord allows two renames a thread per ten minutes and discord.js waits out the rest
const renaming = new Map();

export function renameThread(thread, name) {
    if (thread.name === name || renaming.get(thread.id) === name) return;
    renaming.set(thread.id, name);
    Promise.resolve().then(() => thread.setName(name)).catch(() => {}).finally(() => {
        if (renaming.get(thread.id) === name) renaming.delete(thread.id);
    });
}

async function currentOpener(plan, lead) {
    try {
        const ids = plan.participants.map((p) => p.userId);
        const guild = await client.guilds.fetch(plan.guildId);
        const [names, prefs] = await Promise.all([namesFor(guild, ids), plan.status === 'collecting' ? getPlanningPrefs(ids) : {}]);
        return opener(plan, answerLists(plan, prefs, names), lead);
    } catch (err) {
        console.error(`[plans] ${plan.planId}: no names for the pinned post:`, err);
        return opener(plan, [], lead);
    }
}

async function takeDown(thread, messageId, pointer) {
    const old = await thread.messages.fetch(messageId).catch(() => null);
    if (old) await old.delete().catch(() => old.edit({ content: pointer, components: [] }).catch(() => {}));
}

async function placeOpener(thread, plan, message) {
    await pinMessage(message).catch(() => {});
    await setPlanOpener(plan.planId, message.id);
    if (plan.openerMessageId) await takeDown(thread, plan.openerMessageId, "There's a newer post about this plan below.");
    plan.openerMessageId = message.id;
}

//10008 is Unknown Message, and 30046 is Discord's cap on edits to a message over an hour old
const NEEDS_NEW_POST = [10008, 30046];

async function editOpener(thread, plan, payload) {
    try {
        const message = await thread.messages.fetch(plan.openerMessageId);
        await message.edit(payload);
    } catch (err) {
        if (!NEEDS_NEW_POST.includes(err?.code)) return console.error(`[plans] ${plan.planId}: could not edit the pinned post:`, err);
        const sent = await thread.send({ ...payload, flags: MessageFlags.SuppressNotifications }).catch(() => null);
        if (sent) await placeOpener(thread, plan, sent);
    }
}

export async function updateOpener(plan, thread = null) {
    if (!plan.threadId || !plan.openerMessageId) return;
    thread ??= await client.channels.fetch(plan.threadId).catch(() => null);
    if (!thread) return;
    await reviveThread(thread);
    await editOpener(thread, plan, await currentOpener(plan));

    if (plan.probeThreadMessageId) {
        await takeDown(thread, plan.probeThreadMessageId, 'The yes/no is the pinned message now.');
        await forgetProbeMessage(plan.planId);
    }
}

export async function repostOpener(plan, thread, { lead, mention }) {
    const { content, components } = await currentOpener(plan, lead);
    await placeOpener(thread, plan, await postMentioning(thread, mention, { content, components }));
}

const REFRESH_MS = 3000;
const refreshing = new Set();

//Discord caps how often a message can be edited, so answers close together share one edit
export function refreshOpener(planId) {
    if (refreshing.has(planId)) return;
    refreshing.add(planId);
    setTimeout(() => {
        refreshing.delete(planId);
        announceAfter(planId, 'pinned post', async (plan) => {
            await updateOpener(plan);
            if (plan.status === 'interest') await syncPlanCards(plan, null, { only: hostIdsOf(plan) });
        });
    }, REFRESH_MS).unref();
}

export async function openThread(plan, cfg) {
    const guild = await client.guilds.fetch(plan.guildId);
    const channel = await guild.channels.fetch(cfg.plansChannelId);
    const thread = await createThread(channel, threadName(plan), plan.isPublic ? ChannelType.PublicThread : ChannelType.PrivateThread);
    await setPlanThread(plan.planId, thread.id, channel.id);

    //Discord writes a line for each person added, which would push an earlier post off the screen
    await addToThread(thread, threadPeople(plan));
    await placeOpener(thread, plan, await thread.send(await currentOpener(plan)));
    return { guild, thread };
}

export async function syncPlan(plan, { cfg = null, cards = true } = {}) {
    const thread = plan.threadId ? await client.channels.fetch(plan.threadId).catch(() => null) : null;
    if (thread) {
        await reviveThread(thread);
        await updateOpener(plan, thread);
    }

    const done = cards ? await syncPlanCards(plan, cfg) : 0;
    if (thread) renameThread(thread, threadName(plan));
    return done;
}
