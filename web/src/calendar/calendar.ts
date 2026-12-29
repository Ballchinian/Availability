export const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

export const MONTHS = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
];

export interface Cell {
    day: number;
    date: string;
    inRange: boolean;
}

export interface Month {
    year: number;
    month: number;
    label: string;
    cells: (Cell | null)[];
    inRangeCount: number;
}

function iso(y: number, m: number, d: number): string {
    return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function isoOf(d: Date): string {
    return iso(d.getFullYear(), d.getMonth(), d.getDate());
}

export function isoPlus(date: string, amount: number, unit: 'day' | 'month' | 'year'): string {
    const d = new Date(`${date}T00:00:00`);
    if (unit === 'day') d.setDate(d.getDate() + amount);
    if (unit === 'month') d.setMonth(d.getMonth() + amount);
    if (unit === 'year') d.setFullYear(d.getFullYear() + amount);
    return isoOf(d);
}

const ARROWS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

export function stepDay(from: string, key: string, open: (date: string) => boolean, first: string, last: string): string | null {
    const step = ARROWS[key];
    if (!step) return null;
    for (let d = isoPlus(from, step, 'day'); d >= first && d <= last; d = isoPlus(d, step, 'day')) {
        if (open(d)) return d;
    }
    return from;
}

export function isoFromNow(amount: number, unit: 'day' | 'month' | 'year'): string {
    return isoPlus(isoOf(new Date()), amount, unit);
}

export function nextDay(date: string): string {
    return isoPlus(date, 1, 'day');
}

export function daysSince(ts: string): number {
    return Math.floor((Date.now() - new Date(ts).getTime()) / 86400000);
}

import { shiftDate, nextPlanShape, type RepeatSource, type PlanShape } from '../../../shared/dates.js';
export { weekdayOf, weekdayAllowed as isWeekdayAllowed } from '../../../shared/dates.js';
export { shiftDate, nextPlanShape };
export type { RepeatSource, PlanShape };

const SERIES_LIMIT = 6;

export function repeatSeries(plan: RepeatSource): PlanShape[] {
    const out: PlanShape[] = [];
    if (!plan.repeatWeeks) return out;

    let source = plan;
    for (let i = 0; i < SERIES_LIMIT && source.chosenDate; i++) {
        const shape = nextPlanShape(source, shiftDate(source.chosenDate, 2));
        if (!shape) break;
        out.push(shape);
        source = { repeatWeeks: plan.repeatWeeks, dateRange: shape.dateRange, chosenDate: shape.chosen.date, chosenTime: shape.chosen.time };
    }
    return out;
}

export function countDays(start: string, end: string, allowedWeekdays?: number[] | null): number {
    const a = new Date(`${start}T00:00:00`);
    const b = new Date(`${end}T00:00:00`);
    const span = Math.round((b.getTime() - a.getTime()) / 86400000) + 1;
    if (span < 1) return 0;
    if (!allowedWeekdays || allowedWeekdays.length === 0) return span;

    //setDate, since adding 24 hours drifts the weekday when the clocks change
    let n = 0;
    const d = new Date(a);
    for (let i = 0; i < span; i++) {
        if (allowedWeekdays.includes(d.getDay())) n++;
        d.setDate(d.getDate() + 1);
    }
    return n;
}

export function buildMonths(start: string, end: string): Month[] {
    if (!start || !end) return [];
    const out: Month[] = [];
    const startD = new Date(`${start}T00:00:00`);
    const endD = new Date(`${end}T00:00:00`);
    let y = startD.getFullYear();
    let m = startD.getMonth();

    while (y < endD.getFullYear() || (y === endD.getFullYear() && m <= endD.getMonth())) {
        out.push(buildMonth(y, m, start, end));
        m += 1;
        if (m > 11) {
            m = 0;
            y += 1;
        }
    }
    return out;
}

function buildMonth(year: number, month: number, start: string, end: string): Month {
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const lead = new Date(year, month, 1).getDay();
    const cells: (Cell | null)[] = [];
    for (let i = 0; i < lead; i++) cells.push(null);

    let inRangeCount = 0;
    for (let d = 1; d <= daysInMonth; d++) {
        const date = iso(year, month, d);
        const inRange = date >= start && date <= end;
        if (inRange) inRangeCount += 1;
        cells.push({ day: d, date, inRange });
    }
    return { year, month, label: MONTHS[month], cells, inRangeCount };
}
