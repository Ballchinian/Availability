import { planRole } from '../../roles.js';
import { announceAfter } from '../../announce.js';
import { getCollectingPlansForUser, confirmParticipant, setIn, recordVote } from '../../../db/plans/index.js';
import { getGuildConfig } from '../../../db/guilds.js';
import { getAvailabilityInRange, replaceAvailabilityInRange, getAvailabilitySummary } from '../../../db/availability.js';
import { setCoveredUntil, getPlanningPrefs, addAnswered } from '../../../db/users.js';
import { joinPlan, leavePlan, notifyHostsDropped, announceJoin, announceVote, answersMoved } from '../../../bot/plans/index.js';
import { formatDate, shiftDate, weekdayAllowed, allowedDaysInRange } from '../../../lib/dates.js';
import { validHours } from '../../../lib/hours.js';
import { safeZone } from '../../../lib/zones.js';
import { newlyCovered, answersOn, askFor, daysToFill, inOf } from '../../../lib/coverage.js';
import { takeAction } from '../../../db/ratelimits.js';
import { DAILY_LIMIT, SAVE_LIMIT, NO_GUILD, PLAN_FULL } from '../../../lib/limits.js';
import { dateless, finished, findMe } from './gates.js';

function answerOf(plan, me, prefs, rows, lastUpdatedAt) {
    const collecting = plan.status === 'collecting';
    return {
        in: inOf(me),
        inReason: me.inReason || null,
        ask: collecting ? askFor(plan, me, prefs, rows, lastUpdatedAt).line : '',
        toFill: collecting ? daysToFill(answersOn(plan, prefs, me)) : []
    };
}

async function answerNow(plan, me, prefs) {
    const { start, end } = plan.dateRange;
    const [rows, summary] = await Promise.all([
        getAvailabilityInRange(me.userId, shiftDate(start, -1), shiftDate(end, 1)),
        getAvailabilitySummary(me.userId)
    ]);
    return answerOf(plan, me, prefs, rows, summary.lastUpdatedAt);
}

function readDays(plan, days) {
    if (!Array.isArray(days)) return { error: 'Something was off with the dates you sent.' };
    const { start, end } = plan.dateRange;
    const asked = days.filter(
        (d) => d && typeof d.date === 'string' && d.date >= start && d.date <= end && weekdayAllowed(d.date, plan.allowedWeekdays || null)
    );
    if (!asked.every((d) => validHours(d.hours))) return { error: 'Something was off with the hours you sent.' };
    return { days: asked };
}

export function answerRoutes(router) {
    router.get('/:planId', async (req, res) => {
        const { plan } = req;

        const { me, joinAs } = await findMe(req);
        if (!me) return res.status(403).json({ error: 'You are not on the guest list for this plan.' });
        if (dateless(plan)) return res.status(409).json({ error: dateless(plan) });

        const { start, end } = plan.dateRange;
        const [cfg, rows, summary, prefs] = await Promise.all([
            getGuildConfig(plan.guildId),
            getAvailabilityInRange(req.user.id, shiftDate(start, -1), shiftDate(end, 1)),
            getAvailabilitySummary(req.user.id),
            getPlanningPrefs([req.user.id])
        ]);
        const mine = prefs[req.user.id];

        res.json({
            plan: {
                planId: plan.planId,
                name: plan.name,
                description: plan.description || '',
                start: plan.dateRange.start,
                end: plan.dateRange.end,
                status: plan.status,
                allowedWeekdays: plan.allowedWeekdays || null,
                timeOfDay: plan.timeOfDay || 'any',
                chosenDate: plan.chosenDate || null,
                chosenTime: plan.chosenTime || null,
                chosenNote: plan.chosenNote || null,
                timeZone: safeZone(cfg?.timeZone),
                guildName: cfg?.guildName || ''
            },
            role: planRole(plan, req.user.id) || 'guest',
            canJoin: joinAs !== undefined,
            confirmed: Boolean(me.confirmed),
            confirmedCount: plan.participants.filter((p) => p.confirmed).length,
            totalParticipants: plan.participants.length,
            availability: rows.filter((r) => r.date >= start && r.date <= end),
            coveredUntil: mine?.coveredUntil || null,
            ...answerOf(plan, me, mine, rows, summary.lastUpdatedAt),
            timeZone: safeZone(mine?.timeZone)
        });
    });

    router.post('/:planId/availability', async (req, res) => {
        const { plan } = req;

        const { me, joinAs } = await findMe(req);
        if (!me) return res.status(403).json({ error: 'You are not part of this plan.' });
        if (plan.status === 'cancelled') return res.status(409).json({ error: 'This plan was called off.' });
        if (dateless(plan)) return res.status(409).json({ error: dateless(plan) });
        if (joinAs !== undefined && plan.chosenDate) return res.status(409).json({ error: `This plan is set for ${formatDate(plan.chosenDate)} now.` });

        const { error, days } = readDays(plan, req.body?.days);
        if (error) return res.status(400).json({ error });
        const coveredUntil = req.body?.coveredUntil;
        const { start, end } = plan.dateRange;
        const allowed = plan.allowedWeekdays || null;

        const rl = await takeAction(req.user.id, NO_GUILD, 'save', SAVE_LIMIT);
        if (!rl.allowed) {
            return res.status(429).json({ error: `You have saved ${SAVE_LIMIT} times today. Try again in ${rl.retryAfterHours} hours.` });
        }

        if (joinAs !== undefined && !(await joinPlan(plan, req.user.id, joinAs))) return res.status(409).json({ error: PLAN_FULL });

        const [plans, before] = await Promise.all([getCollectingPlansForUser(req.user.id), getPlanningPrefs([req.user.id])]);

        if (coveredUntil === null || /^\d{4}-\d{2}-\d{2}$/.test(coveredUntil || '')) {
            await setCoveredUntil(req.user.id, coveredUntil || null);
        }

        const onlyDates = allowed ? allowedDaysInRange(start, end, allowed) : null;
        const savedDays = await replaceAvailabilityInRange(req.user.id, start, end, days, onlyDates);
        await addAnswered(req.user.id, { start, end, allowedWeekdays: allowed });
        const updated = await confirmParticipant(plan.planId, req.user.id);
        const after = await getPlanningPrefs([req.user.id]);
        const others = plans.filter((p) => p.planId !== plan.planId);
        const meNow = updated.participants.find((p) => p.userId === req.user.id) || me;

        answersMoved(req.user.id, [...new Set([plan.planId, ...plans.map((p) => p.planId)])]);

        res.json({
            ok: true,
            confirmedCount: updated.participants.filter((p) => p.confirmed).length,
            totalParticipants: updated.participants.length,
            savedDays,
            answers: newlyCovered(others, req.user.id, before[req.user.id], after[req.user.id]),
            ...(await answerNow(updated, meNow, after[req.user.id]))
        });
    });

    router.post('/:planId/join', async (req, res) => {
        const { plan } = req;

        const me = plan.participants.find((p) => p.userId === req.user.id);
        if (!me) return res.status(403).json({ error: 'You are not on the guest list for this plan.' });
        if (plan.status === 'cancelled') return res.status(409).json({ error: 'This plan was called off.' });
        if (dateless(plan)) return res.status(409).json({ error: dateless(plan) });
        if (plan.chosenDate) return res.status(409).json({ error: `This plan is set for ${formatDate(plan.chosenDate)} now.` });

        const { in: value, reason } = req.body || {};
        if (typeof value !== 'boolean') return res.status(400).json({ error: 'Something was off with that answer.' });

        const rl = await takeAction(req.user.id, plan.guildId, 'join', DAILY_LIMIT);
        if (!rl.allowed) {
            return res.status(429).json({ error: `You have answered ${DAILY_LIMIT} times today. Try again in ${rl.retryAfterHours} hours.` });
        }

        const was = inOf(me);
        const why = value ? null : String(reason || '').trim().slice(0, 200) || null;
        const updated = await setIn(plan.planId, req.user.id, value, why);
        const meNow = updated.participants.find((p) => p.userId === req.user.id) || me;
        const prefs = await getPlanningPrefs([req.user.id]);

        const [heard, answer] = await Promise.all([
            announceAfter(plan.planId, 'join', (current) => announceJoin(current, req.user.id, was, why)),
            answerNow(updated, meNow, prefs[req.user.id])
        ]);

        res.json({ ok: true, ...answer, told: heard?.told ?? [], missed: heard?.missed ?? [] });
    });

    router.post('/:planId/vote', async (req, res) => {
        const { plan } = req;

        const { me, joinAs } = await findMe(req);
        if (!me) return res.status(403).json({ error: 'You are not on the guest list for this plan.' });
        const over = finished(plan);
        if (over) return res.status(409).json({ error: over });
        if (!plan.chosenDate) return res.status(409).json({ error: 'This plan has no day to answer for yet.' });
        if (me.invited === false) return res.status(409).json({ error: 'You are not on the list for this date.' });

        const { vote, reason } = req.body || {};
        if (vote !== 'yes' && vote !== 'no') return res.status(400).json({ error: 'Something was off with that answer.' });
        if (joinAs !== undefined && vote === 'no') return res.status(409).json({ error: "You're not on this plan." });

        const rl = await takeAction(req.user.id, plan.guildId, 'vote', DAILY_LIMIT);
        if (!rl.allowed) {
            return res.status(429).json({ error: `You have answered ${DAILY_LIMIT} times today. Try again in ${rl.retryAfterHours} hours.` });
        }

        if (joinAs !== undefined && !(await joinPlan(plan, req.user.id, joinAs))) return res.status(409).json({ error: PLAN_FULL });

        const was = me.vote || null;
        const why = vote === 'no' ? String(reason || '').trim().slice(0, 200) || null : null;
        await recordVote(plan.planId, req.user.id, vote, why);

        const heard = await announceAfter(plan.planId, 'vote', (current) => announceVote(current, req.user.id, was, why));
        res.json({ ok: true, vote, told: heard?.told ?? [], missed: heard?.missed ?? [] });
    });

    router.post('/:planId/leave', async (req, res) => {
        const { plan } = req;

        const me = plan.participants.find((p) => p.userId === req.user.id);
        if (!me) return res.status(403).json({ error: 'You are not part of this plan.' });
        const over = finished(plan);
        if (over) return res.status(409).json({ error: over });

        try {
            await leavePlan(plan, req.user.id, req.user.displayName);
        } catch (err) {
            console.error('[plans] leave failed:', err);
            return res.status(500).json({ error: 'Could not drop you out of the plan.' });
        }

        const { told, missed } = await notifyHostsDropped(plan, req.user.id, null).catch(() => ({ told: [], missed: [] }));
        res.json({ ok: true, told, missed });
    });
}
