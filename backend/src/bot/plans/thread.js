import { ChannelType, MessageFlags } from 'discord.js';
import { client } from '../client.js';
import { createThread, reviveThread, pinMessage } from '../util.js';
import { setPlanThread, setPlanOpener, forgetProbeMessage } from '../../db/plans/index.js';
import { fanOut } from '../../lib/fanout.js';
import { hostIdsOf } from '../../lib/hosts.js';
import { threadName, opener } from './cards.js';
import { syncPlanCards } from './send.js';

export async function addToThread(thread, ids) {
    await fanOut(ids, (id) => thread.members.add(id).catch(() => {}));
}

function threadPeople(plan) {
    return [...new Set([...plan.participants.map((p) => p.userId), ...hostIdsOf(plan)])];
}

export async function addHostToThread(plan, userId) {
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
    await editOpener(thread, plan, opener(plan));

    if (plan.probeThreadMessageId) {
        await takeDown(thread, plan.probeThreadMessageId, 'The yes/no is the pinned message now.');
        await forgetProbeMessage(plan.planId);
    }
}

export async function openThread(plan, cfg) {
    const guild = await client.guilds.fetch(plan.guildId);
    const channel = await guild.channels.fetch(cfg.plansChannelId);
    const thread = await createThread(channel, threadName(plan), ChannelType.PrivateThread);
    await setPlanThread(plan.planId, thread.id, channel.id);

    //No mentions, since adding people to a thread already pings them
    const pinned = await thread.send(opener(plan));
    await pinMessage(pinned).catch(() => {});
    await setPlanOpener(plan.planId, pinned.id);

    await addToThread(thread, threadPeople(plan));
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
