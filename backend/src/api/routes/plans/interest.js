import { makeAPlan } from '../../makeAPlan.js';
import { planRole } from '../../roles.js';
import { markInterest } from '../../../bot/plans/index.js';
import { takeAction } from '../../../db/ratelimits.js';
import { DAILY_LIMIT, PLAN_FULL } from '../../../lib/limits.js';
import { findMe, finished, requireHost } from './gates.js';

export function interestRoutes(router) {
    router.post('/:planId/interest', async (req, res) => {
        const { plan, user } = req;

        const { me, joinAs } = await findMe(req);
        if (!me && planRole(plan, user.id) !== 'host') return res.status(403).json({ error: 'You are not on the guest list for this plan.' });
        const { interested } = req.body || {};
        if (typeof interested !== 'boolean') return res.status(400).json({ error: 'Something was off with that answer.' });
        if (plan.status !== 'interest') return res.status(409).json({ error: finished(plan) || 'This is a plan now. Reload to see its dates.' });
        if (!interested && !plan.participants.includes(me)) return res.status(409).json({ error: "You're not on this plan." });

        const rl = await takeAction(user.id, plan.guildId, 'join', DAILY_LIMIT);
        if (!rl.allowed) {
            return res.status(429).json({ error: `You have answered ${DAILY_LIMIT} times today. Try again in ${rl.retryAfterHours} hours.` });
        }

        if (!(await markInterest(plan, user.id, joinAs ?? user.displayName, interested))) return res.status(409).json({ error: PLAN_FULL });
        res.json({ ok: true, interested });
    });

    router.post('/:planId/make', requireHost, async (req, res) => {
        const { status, error } = await makeAPlan(req.ctx, req.plan, req.user.id, req.body);
        if (error) return res.status(status).json({ error });
        res.json({ ok: true });
    });
}
