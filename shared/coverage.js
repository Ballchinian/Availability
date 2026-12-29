import { shiftDate, weekdayAllowed, formatDay } from './dates.js';

export function askedDays({ start, end, allowedWeekdays } = {}) {
    const days = [];
    if (!start || !end) return days;
    for (let d = start; d <= end; d = shiftDate(d, 1)) {
        if (weekdayAllowed(d, allowedWeekdays)) days.push(d);
    }
    return days;
}

export function datesPassed({ start, end, allowedWeekdays } = {}, today) {
    return askedDays({ start: start > today ? start : today, end, allowedWeekdays }).length === 0;
}

function inWindows(date, answered) {
    return (answered || []).some((w) => date >= w.start && date <= w.end && weekdayAllowed(date, w.allowedWeekdays));
}

export function answeredOn(date, { coveredUntil = null, answered = [] } = {}) {
    return inWindows(date, answered) || Boolean(coveredUntil && date <= coveredUntil);
}

function answeredBy({ coveredUntil = null, answered = [], sentBack = null, theirDays = (d) => [d] }) {
    return (d) => !sentBack && (inWindows(d, answered) || Boolean(coveredUntil && theirDays(d).every((t) => t <= coveredUntil)));
}

export function coverageOf(answers) {
    const days = askedDays(answers.window).filter((d) => d >= (answers.today || ''));
    const done = answeredBy(answers);

    let daysLeft = 0;
    let lastCovered = null;
    for (const d of days) {
        if (!done(d)) daysLeft++;
        else if (!daysLeft) lastCovered = d;
    }

    const state = daysLeft === 0 ? 'covered' : daysLeft === days.length ? 'none' : 'partial';
    return { state, daysLeft, lastCovered, total: days.length };
}

export function daysToFill(answers) {
    const done = answeredBy(answers);
    return askedDays(answers.window).filter((d) => d >= (answers.today || '') && !done(d));
}

export function toFillRuns(answers) {
    const done = answeredBy(answers);
    const runs = [];
    let open = null;
    for (const d of askedDays(answers.window)) {
        if (d < (answers.today || '') || done(d)) open = null;
        else if (open) open[1] = d;
        else runs.push((open = [d, d]));
    }
    return runs;
}

//Participants saved before the question existed have no in
export function inOf(p) {
    if (p.in !== undefined) return p.in;
    return p.confirmed || p.vote === 'yes' ? true : null;
}

export function standing(p, coverage) {
    const joined = inOf(p);
    if (joined === false) return 'out';
    if (joined !== true) return 'not-said';
    if (coverage.state === 'covered') return 'done';
    return coverage.state === 'partial' ? 'days-left' : 'no-dates';
}

export function owes(p, coverage) {
    const s = standing(p, coverage);
    if (s === 'not-said') return 'answer';
    return s === 'days-left' || s === 'no-dates' ? 'days' : null;
}

export function nextStep(row) {
    const here = { label: 'Overview', page: 'overview', asks: false };
    const ask = (label, page) => ({ label, page, asks: true });
    if (row.over) return here;

    if (row.status === 'collecting') {
        if (row.datesPassed) return row.role === 'host' ? ask('Ask about new dates', 'dates') : { ...here, label: 'Waiting for new dates' };
        if (row.onList && row.movedBack) return ask('Go over your dates again', 'plan');
        if (row.onList && row.standing === 'not-said') return ask("Say if you're in", 'plan');
        if (row.onList && row.standing === 'days-left') return ask(`Fill in ${row.daysLeft} ${row.daysLeft === 1 ? 'day' : 'days'}`, 'plan');
        if (row.onList && row.standing === 'no-dates') return ask('Fill in your dates', 'plan');
        return row.readyToPick ? ask('Pick the day', 'overview') : here;
    }

    if (row.status === 'closed' && row.onList && row.invited && !row.answer) return ask("Say if you're coming", 'overview');
    return here;
}

export function askLine(coverage, { free = 0, updated = null, joined = false } = {}) {
    const { state, daysLeft, lastCovered, total } = coverage;
    if (!total || (joined && state === 'covered')) return '';

    if (state === 'covered') {
        const lead = updated
            ? `Your calendar (last updated ${formatDay(updated)}) already answers this`
            : 'Your calendar already answers this';
        if (total === 1) return `${lead}: you're ${free ? '' : 'not '}free that day.`;
        if (!free) return `${lead}: you're not free on any of the ${total} days.`;
        return `${lead}: you're free on ${free} of the ${total} days.`;
    }

    if (state === 'partial') {
        const are = daysLeft === 1 ? 'is 1' : `are ${daysLeft}`;
        if (lastCovered) return `Your calendar answers up to ${formatDay(lastCovered)}, so there ${are} ${daysLeft === 1 ? 'day' : 'days'} after that to fill in.`;
        return `Your calendar answers ${total - daysLeft} of the ${total} days, so there ${are} left to fill in.`;
    }

    return joined ? 'Now fill in your dates.' : 'Then fill in your dates.';
}
