import { ChannelType } from 'discord.js';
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

async function placeThreadMessage(thread, messageId, payload) {
    if (messageId) {
        const msg = await thread.messages.fetch(messageId).catch(() => null);
        if (msg) {
            const edited = await msg.edit(payload).catch(() => null);
            if (edited) return { message: edited, fresh: false };
        }
    }
    const sent = await thread.send(payload).catch(() => null);
    return sent ? { message: sent, fresh: true } : null;
}

export async function updateOpener(plan, thread = null) {
    if (!plan.threadId || !plan.openerMessageId) return;
    thread ??= await client.channels.fetch(plan.threadId).catch(() => null);
    if (!thread) return;
    await reviveThread(thread);

    const placed = await placeThreadMessage(thread, plan.openerMessageId, opener(plan));
    if (placed?.fresh) {
        await pinMessage(placed.message).catch(() => {});
        await setPlanOpener(plan.planId, placed.message.id);
    }

    if (plan.probeThreadMessageId) {
        const old = await thread.messages.fetch(plan.probeThreadMessageId).catch(() => null);
        if (old) await old.delete().catch(() => old.edit({ content: 'The yes/no is the pinned message now.', components: [] }).catch(() => {}));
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
