import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { dayPages } from '../../src/bot/availability.js';

//Before every date in this file, since the list starts at today
beforeAll(() => vi.setSystemTime(new Date('2026-07-01T12:00:00Z')));
afterAll(() => vi.useRealTimers());

const plan = (start, end, allowedWeekdays = null) => ({ planId: 'ab12cd34ef', name: 'Board games', dateRange: { start, end }, allowedWeekdays });

describe('dayPages', () => {
    it('comes back with nothing when no asked weekday falls in the range', () => {
        expect(dayPages(plan('2026-08-03', '2026-08-07', [0, 6]))).toEqual([]);
    });

    it('has nothing left once the last day has gone', () => {
        expect(dayPages(plan('2026-08-01', '2026-08-14'), '2026-08-15')).toEqual([]);
    });

    it('reads today where the plan is', () => {
        vi.setSystemTime(new Date('2026-08-09T20:00:00Z'));
        const auckland = { ...plan('2026-08-01', '2026-08-14'), timeZone: 'Pacific/Auckland' };
        expect(dayPages(auckland)).toEqual([['2026-08-10', '2026-08-11', '2026-08-12', '2026-08-13', '2026-08-14']]);
        vi.setSystemTime(new Date('2026-07-01T12:00:00Z'));
    });
});
