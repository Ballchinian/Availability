import { Router } from 'express';
import { requireUser } from '../../lib/session.js';
import { guildContext } from '../context.js';
import { startPlan } from '../startPlan.js';
import { listMembers } from '../../lib/members.js';

const router = Router();

router.get('/:guildId', requireUser, async (req, res) => {
    const ctx = await guildContext(req.params.guildId, req.user.id);
    if (ctx.error) return res.status(ctx.error).json({ error: ctx.message });
    res.json({
        guildId: ctx.cfg.guildId,
        guildName: ctx.cfg.guildName,
        isMember: ctx.isMember,
        isPlanner: ctx.isPlanner
    });
});

router.get('/:guildId/members', requireUser, async (req, res) => {
    const ctx = await guildContext(req.params.guildId, req.user.id);
    if (ctx.error) return res.status(ctx.error).json({ error: ctx.message });
    if (!ctx.isPlanner) return res.status(403).json({ error: 'Ask an admin for the planner role to do that.' });

    try {
        const list = await listMembers(ctx.guild);
        res.json({ members: list });
    } catch (err) {
        console.error('[members] failed:', err);
        res.status(500).json({ error: 'Could not load the member list.' });
    }
});

router.post('/:guildId/plans', requireUser, async (req, res) => {
    const ctx = await guildContext(req.params.guildId, req.user.id);
    if (ctx.error) return res.status(ctx.error).json({ error: ctx.message });
    if (!ctx.isPlanner) return res.status(403).json({ error: 'Ask an admin for the planner role to start a plan.' });

    try {
        const { status, error, ...made } = await startPlan(ctx, req.user.id, req.body);
        if (error) return res.status(status).json({ error });
        res.json(made);
    } catch (err) {
        console.error('[plans] create failed:', err);
        res.status(500).json({ error: 'Could not create the plan.' });
    }
});

export default router;
