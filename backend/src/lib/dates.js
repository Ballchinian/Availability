import { describeWeekdays as describeDays, weekdayAllowed, isoDate, maxEnd, shiftDate } from '../../../shared/dates.js';

export {
    formatDay, formatDate, formatTime, weekdayOf, weekdayAllowed, REPEAT_WEEKS, describeRepeat, PLAN_SPANS, TIMES_OF_DAY, describeTimeOfDay,
    isoDate, tomorrow, maxEnd, shiftDate, daysBetween, nextInSeries, nextPlanShape
} from '../../../shared/dates.js';

export function describeWeekdays(allowedWeekdays) {
    return describeDays(allowedWeekdays, 'every day');
}

export function today() {
    return isoDate(new Date());
}

export const LAPSE_DAYS = 30;

export const BAD_TIME = 'Pick a time between 00:00 and 23:59.';

export function readTime(time) {
    if (time == null || time === '') return null;
    return typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? time : false;
}

export function checkRange(start, end, now = today()) {
    const shape = /^\d{4}-\d{2}-\d{2}$/;
    if (!shape.test(start) || !shape.test(end)) return 'Pick a valid start and end date.';
    if (start < shiftDate(now, 1)) return 'The start date has to be tomorrow or later.';
    if (end > maxEnd()) return 'The end date cannot be more than two years away.';
    if (start > end) return 'The start date is after the end date.';
    return null;
}

export function eachDay(start, end) {
    const days = [];
    const d = new Date(`${start}T00:00:00`);
    const last = new Date(`${end}T00:00:00`);
    while (d <= last) {
        days.push(isoDate(d));
        d.setDate(d.getDate() + 1);
    }
    return days;
}

export function allowedDaysInRange(start, end, allowedWeekdays) {
    return eachDay(start, end).filter((d) => weekdayAllowed(d, allowedWeekdays));
}

export function cleanWeekdays(input) {
    if (!Array.isArray(input)) return null;
    const set = new Set();
    for (const v of input) {
        //Number() reads null, '' and [] as 0, which is Sunday
        if (typeof v !== 'number' && typeof v !== 'string') continue;
        if (typeof v === 'string' && v.trim() === '') continue;
        const n = Number(v);
        if (Number.isInteger(n) && n >= 0 && n <= 6) set.add(n);
    }
    if (set.size === 0 || set.size === 7) return null;
    return [...set].sort((a, b) => a - b);
}
