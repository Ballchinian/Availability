import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import { buttons, stops } from './markup.js';
import CompareGrid from '../../src/overview/CompareGrid.svelte';
import { formatLong } from '../../src/site/format.js';

describe('the compare grid', () => {
    const draw = (props: Record<string, unknown>) =>
        render(CompareGrid, {
            props: {
                start: '2026-08-01',
                end: '2026-08-14',
                freeByDate: { '2026-08-05': [{ userId: 'a', hours: [] }] },
                inCount: 1,
                ...props
            }
        }).body;

    /*
        Two different things: the day the plan is on, and the day being looked at. Before this
        the grid could only show the second, so scrolling the grid lost track of the first.
    */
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

    it('counts only the people in who have answered a day, and says how many have not', () => {
        const body = draw({ inCount: 3, missAllowed: 1, unansweredByDate: { '2026-08-05': ['b'] } });
        expect(body).toContain(`${formatLong('2026-08-05')}: 1 of 2 free, 24h in common, 1 hasn't answered it`);
    });

    it('marks nothing when no day is set', () => {
        expect(draw({ chosenDate: null })).not.toContain('isset');
        expect(draw({ chosenDate: null })).not.toContain('class="tick"');
    });

    //The ring alone is 1.24:1 on a bright day, so the set day carries a tick in its text colour
    it('ticks the set day', () => {
        const body = draw({ chosenDate: '2026-08-05' });
        expect(body.match(/class="tick"/g)).toHaveLength(1);
        expect(body).toMatch(/class="num">5(<!--[^>]*-->)?<svg class="tick"/);
    });

    //The server refuses a day before today, so the grid does not offer one
    it('draws the days before today as out', () => {
        expect(buttons(draw({ today: '2026-08-06' }))).toBe(9);
    });

    it('keeps every day on a grid that is only looked back at', () => {
        expect(buttons(draw({ today: null }))).toBe(14);
    });

    it('gives the hours in common on each day that has any', () => {
        const body = draw({ freeByDate: { '2026-08-05': [{ userId: 'a', hours: [17, 18] }] } });
        expect(body).toContain('<span class="shared">2h</span>');
        expect(body.match(/<span class="shared"><\/span>/g)).toHaveLength(13);
    });

    //Under "Everyone's days" on the compare page, straight under the h1 on the dates screen
    it('heads its months one level under wherever it sits', () => {
        expect(draw({})).toMatch(/<h3>August 2026(<!---->)?<\/h3>/);
        expect(draw({ level: 2 })).toMatch(/<h2>August 2026(<!---->)?<\/h2>/);
    });
});
