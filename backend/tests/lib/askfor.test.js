import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { askFor } from '../../src/lib/coverage.js';

const bo = { userId: 'bo', in: true };
const weekends = (over = {}) => ({
    planId: 'p1',
    status: 'collecting',
    chosenDate: null,
    timeZone: 'Europe/London',
    dateRange: { start: '2026-09-05', end: '2026-09-20' },
    allowedWeekdays: [0, 6],
    participants: [bo],
    ...over
});
const from = (timeZone) => ({ timeZone, coveredUntil: '2026-12-31', answered: [] });
const allDay = (...dates) => dates.map((date) => ({ date, hours: [] }));
const saved = (plan, prefs, rows) => askFor(plan, bo, prefs, rows, null).saved;

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-12T12:00:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('the days someone has saved for a plan', () => {
    it('counts the days it asks about from today to its last, all day or some hours', () => {
        const rows = [...allDay('2026-09-12', '2026-09-20'), { date: '2026-09-13', hours: [18, 19] }];
        expect(saved(weekends(), from('Europe/London'), rows)).toBe(3);
    });

    it('leaves out days gone, days past its end and weekdays it does not ask about', () => {
        const rows = allDay('2026-09-06', '2026-09-14', '2026-09-26', '2026-09-19');
        expect(saved(weekends(), from('Europe/London'), rows)).toBe(1);
    });

    it.each([['Pacific/Kiritimati'], ['America/Los_Angeles']])('counts a day ticked in %s once, and not for the day it runs into', (zone) => {
        const everyDay = weekends({ allowedWeekdays: null });
        expect(saved(everyDay, from(zone), allDay('2026-09-16'))).toBe(1);
        expect(saved(weekends(), from(zone), allDay('2026-09-18', '2026-09-21'))).toBe(0);
    });
});
