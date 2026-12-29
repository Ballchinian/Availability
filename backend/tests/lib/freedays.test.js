import { describe, it, expect, vi, afterEach } from 'vitest';
import { gatherFreeDays } from '../../src/lib/freedays.js';

//In August Paris is an hour ahead of London, and Kiritimati thirteen

const zoned = (zone) => ({ a: { timeZone: zone }, b: { timeZone: zone } });
const call = (rows, opts) => gatherFreeDays(rows, { zone: 'Europe/London', ...opts });

describe('gatherFreeDays', () => {
    it('sends a day back untouched when both clocks agree', () => {
        const rows = [{ userId: 'a', date: '2026-08-05', hours: [] }];
        expect(call(rows, { userIds: ['a'], prefs: zoned('Europe/London'), start: '2026-08-01', end: '2026-08-14' })).toEqual({
            '2026-08-05': [{ userId: 'a', hours: [] }]
        });
    });

    it('keeps the hours somebody actually picked', () => {
        const rows = [{ userId: 'a', date: '2026-08-05', hours: [21, 20] }];
        expect(call(rows, { userIds: ['a'], prefs: zoned('Europe/London'), start: '2026-08-01', end: '2026-08-14' })).toEqual({
            '2026-08-05': [{ userId: 'a', hours: [20, 21] }]
        });
    });

    it('takes a row with no hours on it as the whole day', () => {
        const rows = [{ userId: 'a', date: '2026-08-05' }];
        expect(call(rows, { userIds: ['a'], prefs: zoned('Europe/London'), start: '2026-08-01', end: '2026-08-14' })).toEqual({
            '2026-08-05': [{ userId: 'a', hours: [] }]
        });
    });

    it('spills an hour ahead onto the evening before', () => {
        const rows = [{ userId: 'a', date: '2026-08-05', hours: [] }];
        const out = call(rows, { userIds: ['a'], prefs: zoned('Europe/Paris'), start: '2026-08-04', end: '2026-08-06' });
        expect(out['2026-08-04']).toEqual([{ userId: 'a', hours: [23] }]);
        expect(out['2026-08-05']).toEqual([{ userId: 'a', hours: Array.from({ length: 23 }, (_, h) => h) }]);
    });

    it('gathers two of their days into one of ours, and a full one goes back to empty', () => {
        const rows = [
            { userId: 'a', date: '2026-08-05', hours: [] },
            { userId: 'a', date: '2026-08-06', hours: [] }
        ];
        expect(call(rows, { userIds: ['a'], prefs: zoned('Pacific/Kiritimati'), start: '2026-08-05', end: '2026-08-05' })).toEqual({
            '2026-08-05': [{ userId: 'a', hours: [] }]
        });
    });

    it('drops whatever still lands outside the range', () => {
        const rows = [
            { userId: 'a', date: '2026-08-04', hours: [] },
            { userId: 'a', date: '2026-08-05', hours: [] },
            { userId: 'a', date: '2026-08-06', hours: [] }
        ];
        const out = call(rows, { userIds: ['a'], prefs: zoned('Europe/London'), start: '2026-08-05', end: '2026-08-05' });
        expect(Object.keys(out)).toEqual(['2026-08-05']);
    });

    it('holds the order the ids were given in', () => {
        const rows = [
            { userId: 'a', date: '2026-08-05', hours: [] },
            { userId: 'b', date: '2026-08-05', hours: [] }
        ];
        const opts = { prefs: zoned('Europe/London'), start: '2026-08-01', end: '2026-08-14' };
        expect(call(rows, { ...opts, userIds: ['a', 'b'] })['2026-08-05'].map((f) => f.userId)).toEqual(['a', 'b']);
        expect(call(rows, { ...opts, userIds: ['b', 'a'] })['2026-08-05'].map((f) => f.userId)).toEqual(['b', 'a']);
    });

    it('has nothing to say about someone with no days saved', () => {
        const rows = [{ userId: 'a', date: '2026-08-05', hours: [] }];
        const out = call(rows, { userIds: ['a', 'b'], prefs: zoned('Europe/London'), start: '2026-08-01', end: '2026-08-14' });
        expect(out['2026-08-05'].map((f) => f.userId)).toEqual(['a']);
    });

    it('ignores rows belonging to anyone not asked about', () => {
        const rows = [
            { userId: 'a', date: '2026-08-05', hours: [] },
            { userId: 'b', date: '2026-08-05', hours: [] }
        ];
        const out = call(rows, { userIds: ['a'], prefs: zoned('Europe/London'), start: '2026-08-01', end: '2026-08-14' });
        expect(out['2026-08-05']).toEqual([{ userId: 'a', hours: [] }]);
    });

    it('falls back the same way for a junk zone and for no zone at all', () => {
        const rows = [{ userId: 'a', date: '2026-08-05', hours: [] }];
        const opts = { userIds: ['a'], start: '2026-08-01', end: '2026-08-14' };
        const junk = call(rows, { ...opts, prefs: { a: { timeZone: 'nonsense/zone' } } });
        expect(junk).toEqual(call(rows, { ...opts, prefs: {} }));
        expect(Object.keys(junk).length).toBeGreaterThan(0);
    });

    describe('answeredOnly', () => {
        afterEach(() => vi.useRealTimers());

        const answers = { a: { timeZone: 'Europe/London', coveredUntil: '2026-08-06', answered: [{ start: '2026-08-10', end: '2026-08-10' }] } };
        const rows = ['2026-08-03', '2026-08-05', '2026-08-08', '2026-08-10'].map((date) => ({ userId: 'a', date, hours: [] }));
        const opts = { userIds: ['a'], prefs: answers, start: '2026-08-01', end: '2026-08-14' };

        it('leaves out days their answer does not reach yet, and keeps days that have gone', () => {
            vi.useFakeTimers({ toFake: ['Date'] });
            vi.setSystemTime(new Date('2026-08-04T12:00:00Z'));
            expect(Object.keys(call(rows, { ...opts, answeredOnly: true })).sort()).toEqual(['2026-08-03', '2026-08-05', '2026-08-10']);
            expect(Object.keys(call(rows, opts))).toHaveLength(4);
        });
    });
});
