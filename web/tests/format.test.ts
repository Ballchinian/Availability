import { describe, it, expect } from 'vitest';
import { formatLong, describeWeekdays } from '../src/site/format.js';

describe('formatLong', () => {
    it('says the date out loud without a leading zero', () => {
        expect(formatLong('2026-08-05')).toBe('Wednesday 5 August 2026');
        expect(formatLong('2026-12-25')).toBe('Friday 25 December 2026');
    });

    it('is blank when there is no date', () => {
        expect(formatLong('')).toBe('');
    });
});

describe('describeWeekdays', () => {
    it('is blank when there is no real restriction', () => {
        expect(describeWeekdays(null)).toBe('');
        expect(describeWeekdays([])).toBe('');
        expect(describeWeekdays([0, 1, 2, 3, 4, 5, 6])).toBe('');
    });
});
