import { guildContext } from '../../context.js';
import { planRole, canJoin } from '../../roles.js';
import { formatDate } from '../../../lib/dates.js';
import { dayHasPassed } from '../../../lib/zones.js';

export async function requireHost(req, res, next) {
    const ctx = await guildContext(req.plan.guildId, req.user.id);
    if (ctx.error) return res.status(ctx.error).json({ error: ctx.message });
    if (!ctx.isMember) return res.status(403).json({ error: 'You are not in that server.' });
    if (planRole(req.plan, req.user.id) !== 'host') {
        return res.status(403).json({ error: 'Only whoever runs this plan can do that.' });
    }
    req.ctx = ctx;
    next();
}

export const byOf = (req) => ({ id: req.user.id, name: req.ctx.member.displayName });

export async function requirePlanner(req, res, next) {
    const ctx = await guildContext(req.plan.guildId, req.user.id, { requirePlanner: true });
    if (ctx.error) return res.status(ctx.error).json({ error: ctx.message });
    if (!planRole(req.plan, req.user.id) && !canJoin(req.plan, req.user.id, ctx)) return res.status(403).json({ error: 'You are not on this plan.' });
    req.ctx = ctx;
    next();
}

//Someone who could join a public plan is read as having said nothing yet
export async function findMe({ plan, user }) {
    const me = plan.participants.find((p) => p.userId === user.id);
    if (me || !plan.isPublic) return { me };
    const ctx = await guildContext(plan.guildId, user.id);
    if (ctx.error || !canJoin(plan, user.id, ctx)) return {};
    return { me: { userId: user.id }, joinAs: ctx.member.displayName };
}

export function refuseFinished(req, res, next) {
    const over = finished(req.plan) || dateless(req.plan);
    if (over) return res.status(409).json({ error: over });
    next();
}

export const dateless = (plan) => (plan.dateRange ? null : 'This has no dates yet.');

export function finished(plan) {
    if (plan.status === 'cancelled') return 'This plan was called off.';
    if (dayHasPassed(plan)) return `This plan was on ${formatDate(plan.chosenDate)}, so nothing about it can change now.`;
    return null;
}
