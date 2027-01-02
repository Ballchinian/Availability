export function formatDay(iso?: string | null): string;
export function formatDate(iso?: string | null): string;
export function formatTime(t?: string | null): string;
export function weekdayOf(date: string): number;
export function weekdayAllowed(date: string, allowedWeekdays?: number[] | null): boolean;
export function describeWeekdays(allowedWeekdays?: number[] | null, everyDay?: string): string;
export const PLAN_SPANS: { label: string; days: number }[];
export const TIMES_OF_DAY: { label: string; value: TimeOfDay }[];
export function describeTimeOfDay(timeOfDay?: TimeOfDay, anyTime?: string): string;
export const REPEAT_WEEKS: number[];
export function describeRepeat(weeks?: number | null): string;
export function isoDate(d: Date): string;
export function tomorrow(): string;
export function maxEnd(): string;
export function shiftDate(date: string, days: number): string;
export function daysBetween(from: string, to: string): number;
export function nextInSeries(date: string, weeks: number, notBefore: string): string | null;

export type TimeOfDay = 'any' | 'daytime' | 'evening';

export interface RepeatSource {
    repeatWeeks: number;
    dateRange: { start: string; end: string };
    chosenDate: string | null;
    chosenTime?: string | null;
    chosenNote?: string | null;
}

export interface PlanShape {
    set: true;
    dateRange: { start: string; end: string };
    chosen: { date: string; time: string | null; note: string | null };
}

export function nextPlanShape(plan: RepeatSource, from?: string): PlanShape | null;
