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

/*
    Server scoped routes: who the logged in person is in this server, the member
    list for the people picker, and creating a plan. Only people with the planner
    role can pull the member list or start a plan, matching the rule that the bot
    only listens to planners.
*/

const router = Router();

//Tells the frontend the server name and whether this person can plan here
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
    if (!ctx.isPlanner) return res.status(403).json({ error: 'You need the planner role to do that.' });

    try {
        const list = await listMembers(ctx.guild);
        res.json({ members: list });
    } catch (err) {
        console.error('[members] failed:', err);
        res.status(500).json({ error: 'Could not load the member list.' });
    }
});

/*
    Makes the plan a form describes and answers what the create form shows for it.

    The thread, the pings and the DMs all run after the response. Everything the planner
    gets back is known the moment createPlan returns, and announcing is forty odd sequential
    Discord calls for a plan of twenty. If it stumbles the plan still exists.
*/
async function startPlan(ctx, userId, form, { guests, hosts }) {
    const actorName = ctx.member.displayName;
    const { planId } = await createPlan({
        guildId: ctx.cfg.guildId,
        name: form.name,
        description: form.description,
        createdBy: userId,
        hostIds: hosts,
        actorName,
        //A plan that already knows its day is announced as decided, and its window is that one day
        dateRange: form.set ? { start: form.date, end: form.date } : form.window,
        participantIds: guests,
        allowedWeekdays: form.set ? null : form.allowedWeekdays,
        timeZone: safeZone(ctx.cfg.timeZone),
        //Coming round is always the day it was on, some weeks later, so a plan with no day yet starts as a one off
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

    //Counted once each, since someone can be named to come and to run it
    const kept = new Set([...guests, ...hosts]);
    const dropped = new Set([...form.participantIds, ...form.hostIds].filter((id) => !kept.has(id))).size;
    return { planId, url: planUrl(planId), invited: guests.length, dropped, ...(form.set ? { set: true } : {}) };
}

router.post('/:guildId/plans', requireUser, async (req, res) => {
    const ctx = await guildContext(req.params.guildId, req.user.id);
    if (ctx.error) return res.status(ctx.error).json({ error: ctx.message });
    if (!ctx.isPlanner) return res.status(403).json({ error: 'You need the planner role to start a plan.' });

    const { error, form } = readPlanForm(req.body, { today: todayIn(ctx.cfg.timeZone) });
    if (error) return res.status(400).json({ error });

    const guests = await realMembers(ctx.guild, form.participantIds);
    if (guests.length === 0) return res.status(400).json({ error: 'None of those people are in the server.' });
    //Whoever made it leads the list, whether or not the form named them
    const hosts = [req.user.id, ...(await realMembers(ctx.guild, form.hostIds)).filter((id) => id !== req.user.id)];

    //A high daily backstop, since the planner role is the real gate on who can do this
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
