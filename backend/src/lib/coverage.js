import { coverageOf, inOf, standing, askedDays, askLine, datesPassed } from '../../../shared/coverage.js';
import { safeZone, todayIn, retimeDay, instantToWall } from './zones.js';
import { gatherFreeDays } from './freedays.js';
import { hostIdsOf } from './hosts.js';
import { owedOn, kindOf } from '../../../shared/planDiff.js';

export { askedDays, datesPassed, answeredOn, coverageOf, daysToFill, toFillRuns, inOf, standing, owes, askLine, nextStep } from '../../../shared/coverage.js';

export function answersOn(plan, prefs, p = null) {
    const planZone = safeZone(plan.timeZone);
    const theirZone = safeZone(prefs?.timeZone);
    const answers = {
        window: { start: plan.dateRange?.start, end: plan.dateRange?.end, allowedWeekdays: plan.allowedWeekdays || null },
        coveredUntil: prefs?.coveredUntil || null,
        answered: prefs?.answered || [],
        today: todayIn(plan.timeZone),
        sentBack: p?.sentBack || null
    };
    if (theirZone !== planZone) answers.theirDays = (d) => retimeDay(planZone, theirZone, d).map((x) => x.date);
    return answers;
}

export function askFor(plan, p, prefs, rows, lastUpdatedAt = null) {
    const answers = answersOn(plan, prefs, p);
    const free = gatherFreeDays(rows.map((r) => ({ ...r, userId: p.userId })), {
        userIds: [p.userId],
        prefs: { [p.userId]: prefs },
        zone: safeZone(plan.timeZone),
        start: plan.dateRange.start,
        end: plan.dateRange.end
    });
    const updated = lastUpdatedAt ? instantToWall(safeZone(prefs?.timeZone), new Date(lastUpdatedAt)).date : null;
    const coverage = coverageOf(answers);
    const days = askedDays(answers.window).filter((d) => d >= answers.today);
    const line = askLine(coverage, {
        free: days.filter((d) => free[d]).length,
        updated,
        joined: inOf(p) === true
    });
    return { state: coverage.state, line, saved: rows.filter((r) => days.includes(r.date)).length };
}

export function savedText(saved) {
    return saved ? `${saved} ${saved === 1 ? 'day' : 'days'} saved.` : "You're in.";
}

function planDatesPassed(plan) {
    return datesPassed({ ...plan.dateRange, allowedWeekdays: plan.allowedWeekdays }, todayIn(plan.timeZone));
}

export const interestedIn = (plan) => plan.participants.filter((p) => inOf(p) === true).map((p) => p.userId);

//The private thread of a plan that began as an interest check still holds people who are not on it
export const joinsInThread = (plan) => Boolean(plan.isPublic || plan.fromInterest);

export function pickedOn(plan) {
    const picked = plan.participants.filter((p) => p.picked !== false);
    const onlyHosts = plan.isPublic && picked.every((p) => hostIdsOf(plan).includes(p.userId));
    return onlyHosts ? [] : picked;
}

export function answeredSoFar(plan, prefs) {
    const on = pickedOn(plan).filter((p) => inOf(p) !== false);
    const done = on.filter((p) => standing(p, coverageOf(answersOn(plan, prefs[p.userId], p))) === 'done');
    return { answered: planDatesPassed(plan) ? 0 : done.length, total: on.length };
}

export function everyoneAnswered(plan, prefs) {
    const { answered, total } = answeredSoFar(plan, prefs);
    return answered > 0 && answered === total;
}

export function rowFor(plan, userId, prefs = {}) {
    const me = plan.participants.find((p) => p.userId === userId) || null;
    const collecting = plan.status === 'collecting';
    const hosting = hostIdsOf(plan).includes(userId);
    const coverage = me && collecting ? coverageOf(answersOn(plan, prefs[userId], me)) : null;
    return {
        role: hosting ? 'host' : 'guest',
        onList: Boolean(me),
        standing: coverage ? standing(me, coverage) : null,
        daysLeft: coverage ? coverage.daysLeft : 0,
        movedBack: Boolean(collecting && me?.sentBack),
        datesPassed: collecting && planDatesPassed(plan),
        answer: me ? me.override || me.vote || (inOf(me) === false ? 'no' : null) : null,
        invited: Boolean(me) && me.invited !== false,
        readyToPick: hosting && collecting && everyoneAnswered(plan, prefs)
    };
}

export function newlyCovered(plans, userId, before, after) {
    return plans
        .filter((plan) => {
            const p = plan.participants.find((q) => q.userId === userId);
            if (!p || inOf(p) === false) return false;
            const now = coverageOf(answersOn(plan, after, p));
            return now.total > 0 && now.state === 'covered' && coverageOf(answersOn(plan, before, p)).state !== 'covered';
        })
        .map((plan) => ({ planId: plan.planId, name: plan.name }));
}

export function owedAcross(before, after, prefs = {}) {
    const owedIn = (plan, id) => {
        const p = plan.participants.find((q) => q.userId === id);
        if (!p) return null;
        return owedOn(p, plan, kindOf(plan) === 'set' ? null : coverageOf(answersOn(plan, prefs[id], p)));
    };
    const ids = new Set([...before.participants, ...after.participants].map((p) => p.userId));
    return Object.fromEntries([...ids].map((id) => [id, { before: owedIn(before, id), after: owedIn(after, id) }]));
}
