import { describe, it, expect } from 'vitest';
import { isoFromNow } from '../src/calendar/calendar.js';
import { comparePlan, unansweredByDate } from '../src/overview/overlap.js';
import type { CompareScreen } from '../src/site/types.js';

describe('unansweredByDate', () => {
    it('opens each run out into its days', () => {
        const out = unansweredByDate([{ userId: 'a', unanswered: [['2026-08-30', '2026-09-01']] }], {});
        expect(out).toEqual({ '2026-08-30': ['a'], '2026-08-31': ['a'], '2026-09-01': ['a'] });
    });

    it('leaves someone out on a day they marked free', () => {
        const out = unansweredByDate(
            [
                { userId: 'a', unanswered: [['2026-08-05', '2026-08-06']] },
                { userId: 'b', unanswered: [['2026-08-05', '2026-08-05']] }
            ],
            { '2026-08-05': [{ userId: 'a' }] }
        );
        expect(out).toEqual({ '2026-08-05': ['b'], '2026-08-06': ['a'] });
    });

    it('has nothing from a backend that sends no runs', () => {
        expect(unansweredByDate([{ userId: 'a' }], {})).toEqual({});
    });
});

describe('comparePlan', () => {
    it('offers no day that has already gone on a plan still asking', () => {
        const gone = isoFromNow(-2, 'day');
        const coming = isoFromNow(2, 'day');
        const free = [{ userId: 'a' }];
        const { scores } = comparePlan({
            plan: { start: gone, end: coming, allowedWeekdays: null, timeZone: 'Europe/London' },
            participants: [{ userId: 'a', in: true }],
            freeByDate: { [gone]: free, [coming]: free }
        } as unknown as CompareScreen);
        expect(scores.filter((s) => s.ids.length).map((s) => s.date)).toEqual([coming]);
    });
});
