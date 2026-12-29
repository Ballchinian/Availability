import { describe, it, expect } from 'vitest';
import { config } from '../../src/config.js';
import { clockMovedLine, suggestZones } from '../../src/bot/timezone.js';

describe('clockMovedLine', () => {
    it('says nothing about plans on a server that has none', () => {
        expect(clockMovedLine(0, 'Asia/Tokyo')).toBe('');
    });

    it('reads as one plan for one plan', () => {
        const line = clockMovedLine(1, 'Asia/Tokyo');

        expect(line).toContain('The one plan here keeps the time written on it');
        expect(line).not.toContain('keep the time');
    });

    it('reads as many for many, and counts them', () => {
        const line = clockMovedLine(4, 'Asia/Tokyo');

        expect(line).toContain('All 4 plans here keep the time written on them');
    });

    it('names the new clock as what 8pm now means', () => {
        expect(clockMovedLine(2, 'Asia/Tokyo')).toContain('still at 8pm, now 8pm Asia/Tokyo');
    });
});

describe('suggestZones', () => {
    it('offers something for an empty box, so the option is findable at all', () => {
        expect(suggestZones('').length).toBeGreaterThan(0);
    });

    it('spreads an empty box across the regions rather than the head of the list', () => {
        const regions = new Set(suggestZones('').map((zone) => zone.split('/')[0]));
        expect(regions.size).toBeGreaterThan(5);
    });

    it('opens on the clock this deployment already runs on', () => {
        expect(suggestZones('')[0]).toBe(config.defaultTimeZone);
    });

    it('never offers more than Discord will show', () => {
        expect(suggestZones('a').length).toBeLessThanOrEqual(25);
    });

    it('finds a zone from the middle of its name, and sorts a typed continent first', () => {
        expect(suggestZones('lond')).toContain('Europe/London');
        expect(suggestZones('new_y')).toContain('America/New_York');
        expect(suggestZones('europe/')[0].startsWith('Europe/')).toBe(true);
    });

    it('reads a typed space as the underscore in the name', () => {
        expect(suggestZones('new york')).toContain('America/New_York');
    });

    it('comes back empty rather than guessing', () => {
        expect(suggestZones('zzzznotazone')).toEqual([]);
    });
});
