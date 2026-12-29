import { client } from './client.js';
import { getGuildConfig, deleteGuildConfig, markSetupBroken } from '../db/guilds.js';
import { getPlanByThread, deletePlan, deletePlansForGuild, deletePlansUnderChannel, removeUserFromGuildPlans } from '../db/plans/index.js';
import { getUserById, forgetUser, getUsersInGuild, removeUserGuild, addUserGuild } from '../db/users.js';
import { deleteAllForUser } from '../db/availability.js';
import { findWritableChannel } from './util.js';
import { syncPlanCards, afterLeaving } from './plans/index.js';
import { dayHasPassed } from '../lib/zones.js';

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
