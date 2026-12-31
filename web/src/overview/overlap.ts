import { askedDays, inOf } from '../../../shared/coverage.js';
import { DAY_HOURS, hoursOf } from '../calendar/hours.js';
import { nextDay } from '../calendar/calendar.js';
import { todayIn } from '../calendar/zone.js';
import type { CompareScreen } from '../site/types.js';

export interface FreePerson {
    userId: string;
    hours?: number[];
}

export interface DayScore {
    date: string;
    ids: string[];
    hours: number[];
    of: number;
}

export function bestTime(free: FreePerson[]): { ids: string[]; hours: number[] } {
    const people = free.map((f) => ({ id: f.userId, hours: new Set(hoursOf(f.hours)) }));
    let best = { ids: [] as string[], hours: [] as number[] };
    for (const hour of DAY_HOURS) {
        const here = people.filter((p) => p.hours.has(hour));
        if (!here.length || here.length < best.ids.length) continue;
        const hours = DAY_HOURS.filter((h) => here.every((p) => p.hours.has(h)));
        if (here.length > best.ids.length || hours.length > best.hours.length) best = { ids: here.map((p) => p.id), hours };
    }
    return best;
}

export function scoreDays(
    dates: string[],
    freeByDate: Record<string, FreePerson[]>,
    unanswered: Record<string, string[]>,
    inCount: number
): DayScore[] {
    return dates.map((date) => ({ date, ...bestTime(freeByDate[date] ?? []), of: inCount - (unanswered[date]?.length ?? 0) }));
}

export function bestDays(scores: DayScore[]): DayScore[] {
    return scores
        .filter((s) => s.ids.length)
        .sort((a, b) => b.ids.length - a.ids.length || a.of - b.of || b.hours.length - a.hours.length || a.date.localeCompare(b.date))
        .slice(0, 3);
}

export function unansweredByDate(
    people: { userId: string; unanswered?: [string, string][] }[],
    freeByDate: Record<string, FreePerson[]>
): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    for (const p of people) {
        for (const [first, last] of p.unanswered || []) {
            for (let d = first; d <= last; d = nextDay(d)) {
                if ((freeByDate[d] || []).some((f) => f.userId === p.userId)) continue;
                (out[d] ||= []).push(p.userId);
            }
        }
    }
    return out;
}

export function comparePlan({ plan, participants, freeByDate, unansweredCounts }: CompareScreen) {
    const inCount = participants.filter((p) => inOf(p) === true).length;
    const unanswered = unansweredCounts
        ? Object.fromEntries(Object.entries(unansweredCounts).map(([date, n]) => [date, Array<string>(n).fill('')]))
        : unansweredByDate(participants, freeByDate);
    const dates = askedDays(plan).filter((d) => d >= todayIn(plan.timeZone));
    return { scores: scoreDays(dates, freeByDate, unanswered, inCount), unanswered };
}
