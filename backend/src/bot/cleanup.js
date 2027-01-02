import { client } from './client.js';
import { getGuildConfig, deleteGuildConfig, markSetupBroken } from '../db/guilds.js';
import { addParticipants, getPlanByThread, deletePlan, deletePlansForGuild, deletePlansUnderChannel, removeUserFromGuildPlans } from '../db/plans/index.js';
import { getUserById, forgetUser, getUsersInGuild, removeUserGuild, addUserGuild } from '../db/users.js';
import { deleteAllForUser } from '../db/availability.js';
import { findWritableChannel } from './util.js';
import { syncPlanCards, afterLeaving, leavePlan, announceAddition, notifyHostsDropped } from './plans/index.js';
import { announceAfter } from '../api/announce.js';
import { dayHasPassed } from '../lib/zones.js';
import { hostIdsOf } from '../lib/hosts.js';
import { namesFor, realMembers } from '../lib/members.js';

//A record made by /free has no list of servers, and reading that as none would wipe their calendar
async function forgetIfOrphaned(userId) {
    const user = await getUserById(userId);
    if (Array.isArray(user?.guilds) && user.guilds.length === 0) {
        await deleteAllForUser(userId);
        await forgetUser(userId);
    }
}

export async function onThreadDelete(thread) {
    const plan = await getPlanByThread(thread.id);
    if (!plan) return;
    await deletePlan(plan.planId);
    await syncPlanCards({ ...plan, deleted: true }).catch((err) => console.error('[cleanup] retiring cards failed:', err));
}

//Discord does not promise a thread delete for every thread a channel takes with it
export async function onChannelDelete(channel) {
    const cfg = await getGuildConfig(channel.guildId);
    const current = Boolean(cfg && cfg.plansChannelId === channel.id);

    const gone = await deletePlansUnderChannel(channel.guildId, channel.id, { unknownParent: current });
    for (const plan of gone) {
        await syncPlanCards({ ...plan, deleted: true }, cfg).catch((err) => console.error('[cleanup] retiring cards failed:', err));
    }

    if (!current) return;

    await markSetupBroken(channel.guildId);

    const guild = channel.guild;
    const fallback = guild ? findWritableChannel(guild) : null;
    if (fallback) {
        await fallback
            .send('The plan bot info channel I made got deleted, so planning is paused. Run `/setup` and I will make a fresh one.')
            .catch(() => {});
    }
    if (cfg.setupBy) {
        try {
            const user = await client.users.fetch(cfg.setupBy);
            await user.send(`The plan bot info channel in ${guild?.name || 'your server'} was deleted, so planning is paused there. Run /setup and I will make a fresh one.`);
        } catch {
            //DMs are closed
        }
    }
}

export async function onGuildDelete(guild) {
    await deletePlansForGuild(guild.id);
    await deleteGuildConfig(guild.id);

    const users = await getUsersInGuild(guild.id);
    for (const u of users) {
        await removeUserGuild(u.userId, guild.id);
        await forgetIfOrphaned(u.userId);
    }
}

export async function onGuildMemberRemove(member) {
    const plans = await removeUserFromGuildPlans(member.guild.id, member.id, { id: member.id, name: member.displayName || '' });
    for (const plan of plans) {
        if (plan.status === 'cancelled' || dayHasPassed(plan)) continue;
        await afterLeaving(plan).catch((err) => console.error(`[cleanup] ${plan.planId} after a member left:`, err));
    }

    const user = await getUserById(member.id);
    if (Array.isArray(user?.guilds)) {
        await removeUserGuild(member.id, member.guild.id);
        await forgetIfOrphaned(member.id);
    }
}

export async function onGuildMemberAdd(member) {
    const user = await getUserById(member.id);
    if (Array.isArray(user?.guilds)) await addUserGuild(member.id, member.guild.id);
}

export async function computeUserGuilds(userId) {
    const ids = [];
    for (const [guildId, guild] of client.guilds.cache) {
        const member = guild.members.cache.get(userId) || (await guild.members.fetch(userId).catch(() => null));
        if (member) ids.push(guildId);
    }
    return ids;
}

async function dropLeavers(plan, ids, guild) {
    const gone = ids.filter((id) => plan.participants.some((p) => p.userId === id));
    const names = await namesFor(guild, gone);
    for (const id of gone) {
        await leavePlan(plan, id, names[id] || '');
        await notifyHostsDropped(plan, id, null).catch(() => {});
    }
}

async function inviteJoiners(plan, ids, guild) {
    if (plan.isPublic) return;
    const known = new Set([...plan.participants.map((p) => p.userId), ...hostIdsOf(plan)]);
    const joiners = await realMembers(guild, ids.filter((id) => !known.has(id)));
    if (!joiners.length) return;
    const updated = await addParticipants(plan.planId, joiners);
    if (updated) await announceAddition(updated, joiners, '');
}

export async function onThreadMembersUpdate(added, removed, thread) {
    const found = await getPlanByThread(thread.id);
    if (!found) return;
    await announceAfter(found.planId, 'thread members', async (plan) => {
        if (dayHasPassed(plan)) return;
        const here = (id) => thread.members.cache.has(id);
        await dropLeavers(plan, [...removed.keys()].filter((id) => !here(id)), thread.guild);
        await inviteJoiners(plan, [...added.keys()].filter(here), thread.guild);
    });
}
