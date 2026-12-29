import { announceAfter } from '../../announce.js';
import { setPlanChosen, setPlanWhen, setReminded, setVoteReminded, setAttendanceOverride, setSentBack, setAskedAgain, markPlanCancelled, addPlanEvent } from '../../../db/plans/index.js';
import { announceOutcome, announceWhenEdit, remindStragglers, remindVoters, announceCancel, syncPlan, applyAttendanceMove, askAgain } from '../../../bot/plans/index.js';
import { weekdayAllowed, readTime, BAD_TIME } from '../../../lib/dates.js';
import { todayIn, dayHasPassed } from '../../../lib/zones.js';
import { inOf } from '../../../lib/coverage.js';
import { takeAction, refundAction } from '../../../db/ratelimits.js';
import { DAILY_LIMIT } from '../../../lib/limits.js';
import { requireHost, byOf, refuseFinished, finished } from './gates.js';

function readDay(plan, { date, time }) {
    if (typeof date !== 'string' || date < plan.dateRange.start || date > plan.dateRange.end) {
        return { error: 'Pick a date inside the plan range.' };
    }
    if (date < todayIn(plan.timeZone)) return { error: 'That date is in the past.' };
    if (!weekdayAllowed(date, plan.allowedWeekdays)) return { error: 'That day is not one this plan asked about.' };
    const read = readTime(time);
    return read === false ? { error: BAD_TIME } : { date, time: read };
}

function narrowedTo(plan, { inviteMode, attendingIds }) {
    if (inviteMode !== 'attending' || !Array.isArray(attendingIds)) return null;
    const here = new Set(plan.participants.map((p) => p.userId));
    const kept = attendingIds.filter((id) => here.has(id));
    if (!kept.length) return null;
    const out = plan.participants.filter((p) => inOf(p) === false).map((p) => p.userId);
    return [...new Set([...kept, ...out])];
}

async function editTime(req, time) {
    const { plan, ctx } = req;
    const actorName = ctx.member.displayName;
    const was = { time: plan.chosenTime || null, note: plan.chosenNote || null };
    await setPlanWhen(plan.planId, time, was.note, byOf(req));
    await addPlanEvent(plan.planId, { type: 'when', by: req.user.id, byName: actorName, time });
    announceAfter(plan.planId, 'when edit', (current) => announceWhenEdit(current, ctx.cfg, { actorName, was }));
}

async function setDay(req, { date, time }) {
    const { plan, ctx } = req;
    const actorName = ctx.member.displayName;
    const changed = Boolean(plan.chosenDate && plan.chosenDate !== date);
    await setPlanChosen(plan.planId, date, time, plan.chosenNote || null, narrowedTo(plan, req.body), byOf(req));

    const event = { type: changed ? 'moved' : 'chosen', by: req.user.id, byName: actorName, date, time, probe: true };
    if (changed) event.from = plan.chosenDate;
    await addPlanEvent(plan.planId, event);

    announceAfter(plan.planId, 'outcome post', (current) => announceOutcome(current, ctx.cfg, { changed, actorName }));
    return changed;
}

export function runningRoutes(router) {
    router.post('/:planId/choose', requireHost, refuseFinished, async (req, res) => {
        const { plan } = req;
        const { error, date, time } = readDay(plan, req.body || {});
        if (error) return res.status(400).json({ error });

        const rl = await takeAction(req.user.id, plan.guildId, 'choose', DAILY_LIMIT);
        if (!rl.allowed) {
            return res.status(429).json({ error: `You have set a date ${DAILY_LIMIT} times today. Try again in ${rl.retryAfterHours} hours.` });
        }

        const answer = { ok: true, chosenDate: date, chosenTime: time, chosenNote: plan.chosenNote || null };

        if (plan.status === 'closed' && plan.chosenDate === date) {
            if (time === (plan.chosenTime || null)) {
                return res.status(400).json({ error: 'Nothing changed there. Move the time to update it.' });
            }
            await editTime(req, time);
            return res.json({ ...answer, changed: false, edited: true });
        }
        res.json({ ...answer, changed: await setDay(req, { date, time }) });
    });

    router.post('/:planId/repair', requireHost, async (req, res) => {
        const { plan, ctx } = req;

        const cards = await syncPlan(plan, { cfg: ctx.cfg }).catch((err) => {
            console.error('[plans] repair failed:', err);
            return null;
        });
        if (cards === null) return res.status(502).json({ error: 'Discord would not answer. Try again in a minute.' });

        const holders = plan.participants.filter((p) => p.cardMessageId).length;
        res.json({ ok: true, cards, holders, thread: Boolean(plan.threadId) });
    });

    router.post('/:planId/attendance', requireHost, refuseFinished, async (req, res) => {
        const { plan, ctx } = req;
        if (!plan.chosenDate) return res.status(400).json({ error: 'Set a date first, then sort out who is coming.' });

        const { userId, status } = req.body || {};
        if (!['coming', 'cant', 'waiting', 'invite'].includes(status)) {
            return res.status(400).json({ error: 'Something was off with that move.' });
        }
        const person = plan.participants.find((p) => p.userId === userId);
        if (!person) return res.status(400).json({ error: 'That person is not on this plan.' });

        const invite = status === 'invite';
        if (invite !== (person.invited === false)) {
            return res.status(400).json({ error: invite ? 'They are already invited to this date.' : 'They are not invited to this date yet.' });
        }

        const override = status === 'coming' ? 'yes' : status === 'cant' ? 'no' : null;
        const answer = { vote: person.vote || null, voteReason: person.voteReason || null, votedAt: person.votedAt || null, override: person.override || null };
        const columnOf = (a) => a.override || a.vote || null;

        let rewrite = false;
        if (status === 'waiting') {
            if (!columnOf(answer)) return res.status(400).json({ error: 'They are already waiting to answer.' });
            await setSentBack(plan.planId, userId, { byName: ctx.member.displayName, at: new Date(), was: answer }, null);
            rewrite = true;
        } else if (person.sentBack?.was && !invite) {
            const was = person.sentBack.was;
            await setSentBack(plan.planId, userId, null, columnOf(was) === override ? was : { ...was, override });
            rewrite = true;
        } else {
            await setAttendanceOverride(plan.planId, userId, override, { reinvite: invite });
        }

        const reached = await announceAfter(plan.planId, 'attendance move', (current) =>
            applyAttendanceMove(current, status, userId, ctx.member.displayName, { rewrite })
        );

        res.json(invite ? { ok: true, dm: reached === true } : { ok: true });
    });

    router.post('/:planId/askagain', requireHost, refuseFinished, async (req, res) => {
        const { plan, ctx } = req;
        if (plan.status !== 'collecting') {
            return res.status(409).json({ error: 'This plan has its day. Move them to Waiting to answer on the board instead.' });
        }
        const person = plan.participants.find((p) => p.userId === req.body?.userId);
        if (!person) return res.status(400).json({ error: 'That person is not on this plan.' });
        const joined = inOf(person);
        if (joined === false) return res.status(400).json({ error: "They said it's not for them, so I don't DM them." });

        const hoursSince = (Date.now() - (person.askedAgainAt ? new Date(person.askedAgainAt).getTime() : 0)) / 3600000;
        if (hoursSince < 24) {
            return res.status(429).json({ error: `Already asked them in the last day. You can ask again in ${Math.ceil(24 - hoursSince)} hours.` });
        }

        const byName = ctx.member.displayName;
        await setAskedAgain(plan.planId, person.userId, joined === true ? { byName, at: new Date(), was: { in: true } } : null);
        const reached = await announceAfter(plan.planId, 'ask again', (current) => askAgain(current, person.userId, byName));
        res.json({ ok: true, dm: reached === true });
    });

    router.post('/:planId/remind', requireHost, refuseFinished, async (req, res) => {
        const { plan, ctx } = req;

        const chasingVotes = Boolean(plan.probeActive && plan.chosenDate);
        const lastAt = chasingVotes ? plan.lastVoteRemindedAt : plan.lastRemindedAt;
        const last = lastAt ? new Date(lastAt).getTime() : 0;
        const hoursSince = (Date.now() - last) / 3600000;
        if (hoursSince < 24) {
            return res.status(429).json({ error: `Already nudged recently. You can remind again in ${Math.ceil(24 - hoursSince)} hours.` });
        }

        const kind = chasingVotes ? 'vote' : 'availability';
        const pinged = chasingVotes
            ? await remindVoters(plan, ctx.member.displayName)
            : await remindStragglers(plan, ctx.member.displayName);
        if (pinged === 0) return res.json({ ok: true, pinged: 0, kind });

        if (chasingVotes) await setVoteReminded(plan.planId);
        else await setReminded(plan.planId);
        await addPlanEvent(plan.planId, { type: 'reminded', by: req.user.id, byName: ctx.member.displayName, kind, count: pinged });
        res.json({ ok: true, pinged, kind });
    });

    router.post('/:planId/cancel', requireHost, async (req, res) => {
        const { plan, ctx } = req;
        if (plan.status === 'cancelled') return res.json({ ok: true });
        if (dayHasPassed(plan)) return res.status(409).json({ error: finished(plan) });

        let cancelled;
        try {
            cancelled = await markPlanCancelled(plan.planId);
            if (!cancelled) return res.json({ ok: true });
            await refundAction(plan.createdBy, plan.guildId, 'create', plan.createdAt);
            await addPlanEvent(plan.planId, { type: 'cancelled', by: req.user.id, byName: ctx.member.displayName });
        } catch (err) {
            console.error('[plans] cancel failed:', err);
            return res.status(500).json({ error: 'Could not call the plan off.' });
        }

        announceAfter(plan.planId, 'cancel announce', (current) => announceCancel(current, ctx.member.displayName), { cancel: true });

        res.json({ ok: true });
    });
}
