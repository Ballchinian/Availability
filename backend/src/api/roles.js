import { PermissionFlagsBits } from 'discord.js';
import { hostIdsOf } from '../lib/hosts.js';

export function planRole(plan, userId) {
    if (hostIdsOf(plan).includes(userId)) return 'host';
    return plan.participants.some((p) => p.userId === userId) ? 'guest' : null;
}

export function canJoin(plan, userId, ctx) {
    if (!plan.isPublic || !ctx.isMember || plan.participants.some((p) => p.userId === userId)) return false;
    const channel = ctx.guild.channels.cache.get(plan.threadParentId || ctx.cfg.plansChannelId);
    return Boolean(channel?.permissionsFor(ctx.member)?.has(PermissionFlagsBits.ViewChannel));
}

export function canTakeOn(plan, userId, ctx, here) {
    if (!ctx.isMember || hostIdsOf(plan).includes(userId)) return false;
    return ctx.canManage || (ctx.isPlanner && here.length === 0);
}
