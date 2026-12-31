import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import { buttons, stops } from './markup.js';
import CompareGrid from '../../src/overview/CompareGrid.svelte';
import { DAY_HOURS } from '../../src/calendar/hours.js';
import { formatLong } from '../../src/site/format.js';
import type { DayScore } from '../../src/overview/overlap.js';

describe('the compare grid', () => {
    const scored = (day: Partial<DayScore> = {}): DayScore[] =>
        Array.from({ length: 14 }, (_, i) => {
            const date = `2026-08-${String(i + 1).padStart(2, '0')}`;
            return date === '2026-08-05' ? { date, ids: ['a'], hours: DAY_HOURS, of: 1, ...day } : { date, ids: [], hours: [], of: 1 };
        });
    const draw = (props: Record<string, unknown>) =>
        render(CompareGrid, {
            props: { start: '2026-08-01', end: '2026-08-14', scores: scored(), onpick: () => {}, ...props }
        }).body;

    it('is one Tab stop, on the day being looked at', () => {
        expect(stops(draw({ selectedDate: '2026-08-07' }))).toEqual([expect.stringContaining(formatLong('2026-08-07'))]);
    });

    it('is on its first day before any is picked', () => {
        expect(stops(draw({}))).toEqual([expect.stringContaining(formatLong('2026-08-01'))]);
    });

    it('marks the set day apart from the day being looked at', () => {
        const body = draw({ chosenDate: '2026-08-05', selectedDate: '2026-08-07' });
        expect(body).toContain('isset');
        expect(body).toContain('chosen');
    });

    it('says which day is set in the accessible name too', () => {
        expect(draw({ chosenDate: '2026-08-05' })).toContain('the day this plan is set for');
    });

    it('says how many can make each day and for how long, and how many have not answered it', () => {
        const day = formatLong('2026-08-05');
        const one = draw({ scores: scored({ of: 2 }), unansweredByDate: { '2026-08-05': ['b'] } });
        expect(one).toContain(`"${day}: 1 of 2 can make it, 24h together, 1 hasn't answered it"`);
        const two = draw({ unansweredByDate: { '2026-08-05': ['b', 'c'] } });
        expect(two).toContain(`"${day}: 1 of 1 can make it, 24h together, 2 haven't answered it"`);
    });

    it('gives no hours for a day nobody can make', () => {
        expect(draw({})).toContain(`"${formatLong('2026-08-06')}: 0 of 1 can make it"`);
    });

    it('marks nothing when no day is set', () => {
        expect(draw({ chosenDate: null })).not.toContain('isset');
        expect(draw({ chosenDate: null })).not.toContain('class="tick"');
    });

    it('ticks the set day', () => {
        const body = draw({ chosenDate: '2026-08-05' });
        expect(body.match(/class="tick"/g)).toHaveLength(1);
        expect(body).toMatch(/class="num">5(<!--[^>]*-->)?<svg class="tick"/);
    });

    it('can press every day that has a score, and starts on the first of them', () => {
        expect(buttons(draw({}))).toBe(14);
        const some = draw({ scores: scored().filter((s) => s.date > '2026-08-05' && s.date !== '2026-08-08') });
        expect(buttons(some)).toBe(8);
        expect(some).not.toContain(`"${formatLong('2026-08-08')}: `);
        expect(stops(some)).toEqual([expect.stringContaining(formatLong('2026-08-06'))]);
    });

    it('gives the hours in common on each day that has any', () => {
        const body = draw({ scores: scored({ hours: [17, 18] }) });
        expect(body).toContain('<span class="shared">2h</span>');
        expect(body.match(/<span class="shared"><\/span>/g)).toHaveLength(13);
    });

    it('heads its months one level under wherever it sits', () => {
        expect(draw({})).toMatch(/<h3>August 2026(<!---->)?<\/h3>/);
        expect(draw({ level: 2 })).toMatch(/<h2>August 2026(<!---->)?<\/h2>/);
    });
});
