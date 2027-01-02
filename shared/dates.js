//shared/package.json has to say "type": "module", or node reads this as commonjs and the service dies on boot

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatDay(iso) {
    if (!iso) return '';
    const [, m, d] = iso.split('-');
    return `${WEEKDAY_SHORT[weekdayOf(iso)]} ${Number(d)} ${MONTH_SHORT[Number(m) - 1]}`;
}

export function formatDate(iso) {
    if (!iso) return '';
    return `${formatDay(iso)} ${iso.slice(0, 4)}`;
}

export function formatTime(t) {
    if (!t || !/^\d{2}:\d{2}$/.test(t)) return '';
    const [h, m] = t.split(':').map(Number);
    const period = h < 12 ? 'am' : 'pm';
    const base = h % 12 === 0 ? 12 : h % 12;
    return m === 0 ? `${base}${period}` : `${base}:${String(m).padStart(2, '0')}${period}`;
}

//UTC, since some zones move their clocks at midnight and land on the day before
export function weekdayOf(date) {
    return new Date(`${date}T00:00:00Z`).getUTCDay();
}

export function weekdayAllowed(date, allowedWeekdays) {
    if (!Array.isArray(allowedWeekdays) || allowedWeekdays.length === 0) return true;
    return allowedWeekdays.includes(weekdayOf(date));
}

const WEEKDAY_LONG = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0];

export function describeWeekdays(allowedWeekdays, everyDay = '') {
    if (!Array.isArray(allowedWeekdays) || allowedWeekdays.length === 0 || allowedWeekdays.length === 7) {
        return everyDay;
    }
    const set = new Set(allowedWeekdays);
    const key = [...allowedWeekdays].sort((a, b) => a - b).join(',');
    if (key === '0,6') return 'weekends';
    if (key === '1,2,3,4,5') return 'weekdays';
    const names = MONDAY_FIRST.filter((d) => set.has(d)).map((d) => WEEKDAY_LONG[d]);
    if (names.length === 1) return names[0];
    return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

export const PLAN_SPANS = [
    { label: 'Next 2 weeks', days: 14 },
    { label: 'Next 4 weeks', days: 28 },
    { label: 'Next 3 months', days: 90 }
];

export const TIMES_OF_DAY = [
    { label: 'Any time', value: 'any' },
    { label: 'Daytime', value: 'daytime' },
    { label: 'Evening', value: 'evening' }
];

export function describeTimeOfDay(timeOfDay, anyTime = '') {
    if (timeOfDay === 'daytime') return 'in the daytime';
    return timeOfDay === 'evening' ? 'in the evening' : anyTime;
}

export const REPEAT_WEEKS = [1, 2, 4];

export function describeRepeat(weeks) {
    if (!weeks) return '';
    if (weeks === 1) return 'every week';
    if (weeks === 2) return 'every other week';
    return `every ${weeks} weeks`;
}

export function isoDate(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

export function tomorrow() {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return isoDate(d);
}

export function maxEnd() {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 2);
    return isoDate(d);
}

//UTC, since some zones move their clocks at midnight and land on the wrong day
export function shiftDate(date, days) {
    const d = new Date(`${date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
}

export function daysBetween(from, to) {
    return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

const MAX_SKIPS = 200;

export function nextInSeries(date, weeks, notBefore) {
    let next = shiftDate(date, weeks * 7);
    for (let skipped = 0; next < notBefore && skipped < MAX_SKIPS; skipped++) {
        next = shiftDate(next, weeks * 7);
    }
    return next < notBefore ? null : next;
}

export function nextPlanShape(plan, from = tomorrow()) {
    if (!plan.chosenDate) return null;
    const date = nextInSeries(plan.chosenDate, plan.repeatWeeks, from);
    if (!date || date > maxEnd()) return null;
    return { set: true, dateRange: { start: date, end: date }, chosen: { date, time: plan.chosenTime || null, note: plan.chosenNote || null } };
}
