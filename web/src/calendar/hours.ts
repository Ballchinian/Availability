//backend/src/lib/hours.js holds the same list in the same order
export const DAY_HOURS = [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 0, 1, 2, 3, 4];
export const HOUR_COUNT = DAY_HOURS.length;

export function hourLabel(h: number): string {
    const period = h < 12 ? 'am' : 'pm';
    const base = h % 12 === 0 ? 12 : h % 12;
    return `${base}${period}`;
}

export function hoursOf(hours?: number[]): number[] {
    return hours && hours.length ? hours : DAY_HOURS;
}

export function storedHours(lit: number[]): number[] {
    return lit.length === HOUR_COUNT ? [] : lit;
}

export function withHour(lit: number[], h: number, on: boolean): number[] {
    return DAY_HOURS.filter((x) => (x === h ? on : lit.includes(x)));
}

export function formatHours(hours?: number[]): string {
    if (!hours || !hours.length || hours.length === HOUR_COUNT) return 'all day';

    const sorted = [...hours]
        .filter((h) => DAY_HOURS.includes(h))
        .sort((a, b) => DAY_HOURS.indexOf(a) - DAY_HOURS.indexOf(b));

    const runs: [number, number][] = [];
    let runStart = sorted[0];
    let prev = sorted[0];
    for (let i = 1; i < sorted.length; i++) {
        const h = sorted[i];
        if (DAY_HOURS.indexOf(h) === DAY_HOURS.indexOf(prev) + 1) {
            prev = h;
        } else {
            runs.push([runStart, prev]);
            runStart = h;
            prev = h;
        }
    }
    runs.push([runStart, prev]);

    return runs.map(([a, b]) => `${hourLabel(a)} to ${hourLabel((b + 1) % 24)}`).join(', ');
}
