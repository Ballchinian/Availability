import { Router } from 'express';
import { requireUser } from '../../lib/session.js';
import { guildContext } from '../context.js';
import { announceAfter } from '../announce.js';
import { readPlanForm } from '../planForm.js';
import { createPlan, setPlanChosen } from '../../db/plans/index.js';
import { announcePlan, announceSetPlan, notifyHostsPicked } from '../../bot/plans/index.js';
import { planUrl } from '../../bot/util.js';
import { takeAction } from '../../db/ratelimits.js';
import { DAILY_LIMIT } from '../../lib/limits.js';
import { realMembers, listMembers } from '../../lib/members.js';
import { safeZone, todayIn } from '../../lib/zones.js';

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

async function startPlan(ctx, userId, form, { guests, hosts }) {
    const actorName = ctx.member.displayName;
    const { planId } = await createPlan({
        guildId: ctx.cfg.guildId,
        name: form.name,
        description: form.description,
        createdBy: userId,
        hostIds: hosts,
        actorName,
        dateRange: form.set ? { start: form.date, end: form.date } : form.window,
        participantIds: guests,
        allowedWeekdays: form.set ? null : form.allowedWeekdays,
        timeZone: safeZone(ctx.cfg.timeZone),
        repeatWeeks: form.set ? form.repeatWeeks : null,
        repeatBy: { id: userId, name: actorName }
    });

    if (form.set) {
        await setPlanChosen(planId, form.date, form.time, null);
        announceAfter(planId, 'set-plan announce', (current) => announceSetPlan(current, ctx.cfg, actorName));
    } else {
        announceAfter(planId, 'announce', (current) => announcePlan(current, ctx.cfg, actorName));
    }
    announceAfter(planId, 'hosts picked', (current) => notifyHostsPicked(current, userId));

    const kept = new Set([...guests, ...hosts]);
    const dropped = new Set([...form.participantIds, ...form.hostIds].filter((id) => !kept.has(id))).size;
    return { planId, url: planUrl(planId), invited: guests.length, dropped, ...(form.set ? { set: true } : {}) };
}

router.post('/:guildId/plans', requireUser, async (req, res) => {
    const ctx = await guildContext(req.params.guildId, req.user.id);
    if (ctx.error) return res.status(ctx.error).json({ error: ctx.message });
    if (!ctx.isPlanner) return res.status(403).json({ error: 'Ask an admin for the planner role to start a plan.' });

    const { error, form } = readPlanForm(req.body, { today: todayIn(ctx.cfg.timeZone) });
    if (error) return res.status(400).json({ error });

    const guests = await realMembers(ctx.guild, form.participantIds);
    if (guests.length === 0) return res.status(400).json({ error: 'None of those people are in the server.' });
    const hosts = [req.user.id, ...(await realMembers(ctx.guild, form.hostIds)).filter((id) => id !== req.user.id)];

    const rl = await takeAction(req.user.id, req.params.guildId, 'create', DAILY_LIMIT);
    if (!rl.allowed) {
        return res.status(429).json({ error: `You have started your ${DAILY_LIMIT} plans for today. Try again in ${rl.retryAfterHours} hours.` });
    }

    try {
        res.json(await startPlan(ctx, req.user.id, form, { guests, hosts }));
    } catch (err) {
        console.error('[plans] create failed:', err);
        res.status(500).json({ error: 'Could not create the plan.' });
    }
});

export default router;
