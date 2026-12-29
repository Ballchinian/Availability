//web/src/calendar/hours.ts holds the same list, and packHours needs every hour under 32
export const DAY_HOURS = [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 0, 1, 2, 3, 4];

const ALLOWED = new Set(DAY_HOURS);

export function validHours(hours) {
    if (hours === undefined || hours === null) return true;
    if (!Array.isArray(hours)) return false;
    if (hours.length > DAY_HOURS.length) return false;

    const seen = new Set();
    for (const h of hours) {
        if (!ALLOWED.has(h) || seen.has(h)) return false;
        seen.add(h);
    }
    return true;
}
