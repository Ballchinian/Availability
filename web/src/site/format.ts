import { MONTHS, weekdayOf } from '../calendar/calendar.js';

export { formatDay, formatDate, formatTime, describeWeekdays, REPEAT_WEEKS, PLAN_SPANS, TIMES_OF_DAY, describeTimeOfDay, describeRepeat } from '../../../shared/dates.js';

export function listNames(names: string[]): string {
    if (names.length < 2) return names[0] ?? '';
    return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function formatLong(iso: string): string {
    if (!iso) return '';
    const [y, m, d] = iso.split('-');
    return `${WEEKDAY_NAMES[weekdayOf(iso)]} ${Number(d)} ${MONTHS[Number(m) - 1]} ${y}`;
}
