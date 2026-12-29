import { hostIdsOf } from '../lib/hosts.js';

export function planRole(plan, userId) {
    if (hostIdsOf(plan).includes(userId)) return 'host';
    return plan.participants.some((p) => p.userId === userId) ? 'guest' : null;
}

export function canTakeOn(plan, userId, ctx, here) {
    if (!ctx.isMember || hostIdsOf(plan).includes(userId)) return false;
    return ctx.canManage || (ctx.isPlanner && here.length === 0);
}
