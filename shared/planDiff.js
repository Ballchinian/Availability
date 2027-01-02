import { inOf, owes } from './coverage.js';

export function kindOf(plan) {
    return plan.status === 'closed' && plan.chosenDate ? 'set' : 'collect';
}

function aboutOf(plan) {
    return [plan.description, plan.chosenNote].filter(Boolean).join(' ');
}

const idsOf = (people) => (people || []).map((p) => p.userId);
const missing = (from, to) => from.filter((id) => !to.includes(id));
const daysKey = (days) => (days?.length && days.length < 7 ? [...days].sort().join() : '');

export function diffPlan(before, after) {
    const changes = [];
    if (before.name !== after.name) changes.push({ type: 'name', from: before.name, to: after.name });
    if (aboutOf(before) !== aboutOf(after)) changes.push({ type: 'description', to: aboutOf(after) });

    const day = { date: after.chosenDate, time: after.chosenTime || null };
    const window = { start: after.dateRange.start, end: after.dateRange.end, allowedWeekdays: after.allowedWeekdays || null };
    if (kindOf(after) === 'set') {
        if (kindOf(before) !== 'set') changes.push({ type: 'set', ...day });
        else if (before.chosenDate !== day.date) changes.push({ type: 'day', from: before.chosenDate, ...day });
        else if ((before.chosenTime || null) !== day.time) changes.push({ type: 'time', from: before.chosenTime || null, to: day.time });
    } else if (kindOf(before) === 'set') {
        changes.push({ type: 'collect', ...window });
    } else if (
        before.dateRange.start !== window.start ||
        before.dateRange.end !== window.end ||
        daysKey(before.allowedWeekdays) !== daysKey(window.allowedWeekdays)
    ) {
        changes.push({ type: 'window', ...window });
    }

    const timeOfDay = after.timeOfDay || 'any';
    if (kindOf(after) === 'collect' && (before.timeOfDay || 'any') !== timeOfDay) changes.push({ type: 'timeOfDay', to: timeOfDay });

    if ((before.repeatWeeks || null) !== (after.repeatWeeks || null)) {
        changes.push({ type: 'repeat', from: before.repeatWeeks || null, to: after.repeatWeeks || null });
    }

    const [was, now] = [idsOf(before.participants), idsOf(after.participants)];
    if (missing(now, was).length) changes.push({ type: 'added', ids: missing(now, was) });
    if (missing(was, now).length) changes.push({ type: 'removed', ids: missing(was, now) });

    const [ran, runs] = [before.hostIds || [], after.hostIds || []];
    if (missing(runs, ran).length || missing(ran, runs).length) {
        changes.push({ type: 'hosts', added: missing(runs, ran), removed: missing(ran, runs) });
    }
    return changes;
}

export function listed(changes) {
    return changes.filter((c) => c.type !== 'added' && c.type !== 'removed' && c.type !== 'hosts');
}

export function owedOn(p, plan, coverage) {
    if (inOf(p) === false) return null;
    if (kindOf(plan) === 'set') return p.invited === false || p.override || p.vote ? null : 'vote';
    return owes(p, coverage);
}

const TO_EVERYONE = new Set(['set', 'day', 'time', 'collect', 'window', 'timeOfDay']);

const answerOf = (p) => p.override || p.vote || null;

export function whoHears(before, after, { quiet = false, owed = {} } = {}) {
    const set = kindOf(after) === 'set';
    const loud = !quiet && diffPlan(before, after).some((c) => TO_EVERYONE.has(c.type) || (c.type === 'description' && set));
    const was = new Map((before.participants || []).map((p) => [p.userId, p]));

    const heard = [];
    for (const p of after.participants || []) {
        const old = was.get(p.userId);
        if (!old || inOf(p) === false || (set && p.invited === false)) continue;
        const { before: had = null, after: has = null } = owed[p.userId] || {};
        const why = answerOf(old) && !answerOf(p) ? 'cleared' : has && !had ? has : loud ? 'changed' : null;
        if (why) heard.push({ userId: p.userId, why });
    }
    return heard;
}
