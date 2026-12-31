import { describe, it, expect } from 'vitest';
import { DAY_HOURS } from '../src/calendar/hours.js';
import { bestDays, bestTime, scoreDays } from '../src/overview/overlap.js';
import type { DayScore, FreePerson } from '../src/overview/overlap.js';

describe('bestTime', () => {
    const best = (free: FreePerson[]) => {
        const { ids, hours } = bestTime(free);
        return { ids: [...ids].sort(), hours };
    };

    it('has nobody and no hours when nobody is free', () => {
        expect(bestTime([])).toEqual({ ids: [], hours: [] });
    });

    it('takes missing and empty hours both as the whole day', () => {
        expect(best([{ userId: 'a' }, { userId: 'b', hours: [] }])).toEqual({ ids: ['a', 'b'], hours: DAY_HOURS });
    });

    it('leaves out the one person whose hours miss everybody else', () => {
        const free = [{ userId: 'a', hours: [9] }, { userId: 'b', hours: [18, 19, 20] }, { userId: 'c', hours: [18, 19] }];
        expect(best(free)).toEqual({ ids: ['b', 'c'], hours: [18, 19] });
    });

    it('takes more people for an hour over fewer for longer', () => {
        const free = [{ userId: 'a', hours: [17, 18, 19, 20] }, { userId: 'b', hours: [17, 18, 19, 20] }, { userId: 'c', hours: [20] }];
        expect(best(free)).toEqual({ ids: ['a', 'b', 'c'], hours: [20] });
    });

    it('takes the longer time between two groups of the same size', () => {
        const free = [
            { userId: 'a', hours: [9] },
            { userId: 'b', hours: [9] },
            { userId: 'c', hours: [18, 19] },
            { userId: 'd', hours: [18, 19] }
        ];
        expect(best(free)).toEqual({ ids: ['c', 'd'], hours: [18, 19] });
    });

    it('gives every hour the group shares, across a gap and past midnight in day order', () => {
        const free = [{ userId: 'a', hours: [0, 1, 9, 10, 23] }, { userId: 'b', hours: [0, 1, 9, 22, 23] }];
        expect(best(free)).toEqual({ ids: ['a', 'b'], hours: [9, 23, 0, 1] });
    });
});

describe('scoreDays', () => {
    it('scores each date in the order given, out of the people who have answered it', () => {
        const free = { '2026-08-05': [{ userId: 'a' }, { userId: 'b', hours: [9] }] };
        const scores = scoreDays(['2026-08-07', '2026-08-05'], free, { '2026-08-05': ['c'] }, 3);
        expect(scores.map((s) => ({ ...s, ids: [...s.ids].sort() }))).toEqual([
            { date: '2026-08-07', ids: [], hours: [], of: 3 },
            { date: '2026-08-05', ids: ['a', 'b'], hours: [9], of: 2 }
        ]);
    });
});

describe('bestDays', () => {
    const score = (date: string, can: number, of: number, hours: number): DayScore => ({
        date,
        ids: ['a', 'b', 'c', 'd'].slice(0, can),
        hours: DAY_HOURS.slice(0, hours),
        of
    });
    const order = (...scores: DayScore[]) => bestDays(scores).map((s) => s.date);

    it('puts the most people first, however many others cannot', () => {
        expect(order(score('2026-08-01', 2, 2, 24), score('2026-08-02', 3, 6, 1))).toEqual(['2026-08-02', '2026-08-01']);
    });

    it('then the fewest who answered and cannot, over a longer time together', () => {
        expect(order(score('2026-08-01', 2, 4, 24), score('2026-08-02', 2, 3, 1))).toEqual(['2026-08-02', '2026-08-01']);
    });

    it('then the longest time together, over an earlier date', () => {
        expect(order(score('2026-08-01', 2, 3, 2), score('2026-08-02', 2, 3, 5))).toEqual(['2026-08-02', '2026-08-01']);
    });

    it('then the earlier date, whichever came first', () => {
        expect(order(score('2026-09-01', 2, 3, 2), score('2026-08-31', 2, 3, 2))).toEqual(['2026-08-31', '2026-09-01']);
    });

    it('stops at three', () => {
        const days = [1, 2, 3, 4].map((can) => score(`2026-08-0${can}`, can, 4, 3));
        expect(order(...days)).toEqual(['2026-08-04', '2026-08-03', '2026-08-02']);
    });

    it('leaves out a day nobody can make, even with room for it', () => {
        expect(order(score('2026-08-01', 0, 3, 0), score('2026-08-02', 1, 3, 1))).toEqual(['2026-08-02']);
    });

    it('leaves the array it was given in its own order', () => {
        const given = [score('2026-08-01', 1, 3, 1), score('2026-08-02', 3, 3, 1)];
        bestDays(given);
        expect(given.map((s) => s.date)).toEqual(['2026-08-01', '2026-08-02']);
    });
});
