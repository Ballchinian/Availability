import { PermissionFlagsBits } from 'discord.js';
import { client } from '../bot/client.js';
import { canPlan } from '../bot/permissions.js';
import { getGuildConfig } from '../db/guilds.js';

export async function guildContext(guildId, userId, { requirePlanner = false } = {}) {
    const guild = await client.guilds.fetch(guildId).catch(() => null);
    if (!guild) return { error: 404, message: 'I am not in that server.' };

    const cfg = await getGuildConfig(guildId);
    if (!cfg || !cfg.setupComplete) return { error: 400, message: 'That server has not run /setup yet.' };

    const member = await guild.members.fetch(userId).catch(() => null);
    const isMember = Boolean(member);
    const isPlanner = isMember && canPlan(member, cfg);
    const canManage = isMember && member.permissions.has(PermissionFlagsBits.ManageGuild);

    if (requirePlanner) {
        if (!isMember) return { error: 403, message: 'You are not in that server.' };
        if (!isPlanner) return { error: 403, message: 'Ask an admin for the planner role to do that.' };
    }

    return { guild, cfg, member, isMember, isPlanner, canManage };
}
