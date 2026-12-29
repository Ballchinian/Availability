import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import { bare, buttons, stops, silent } from './markup.js';
import DayGrid from '../../src/calendar/DayGrid.svelte';
import TimePicker from '../../src/calendar/TimePicker.svelte';
import { isoFromNow } from '../../src/calendar/calendar.js';
import { formatLong } from '../../src/site/format.js';

//Counted off today, since the grid reads the clock itself
describe('the fill-in grid', () => {
    const draw = (selection: Record<string, number[]> = {}) =>
        render(DayGrid, { props: { start: isoFromNow(-3, 'day'), end: isoFromNow(3, 'day'), selection } }).body;

    it('locks the days already gone', () => {
        expect(buttons(draw())).toBe(4);
    });

    it('picks out the days still to answer, on screen and by name', () => {
        const left = isoFromNow(2, 'day');
        const body = render(DayGrid, { props: { start: isoFromNow(0, 'day'), end: isoFromNow(3, 'day'), toFill: [left] } }).body;
        expect(body.match(/class="day is-new"/g)).toHaveLength(1);
        expect(body).toContain(`aria-label="${formatLong(left)}, still to answer"`);
    });

    it('says which days are past the date the calendar answers up to', () => {
        const body = render(DayGrid, { props: { start: isoFromNow(0, 'day'), end: isoFromNow(3, 'day'), coveredUntil: isoFromNow(2, 'day') } }).body;
        expect(body).toContain(`aria-label="${formatLong(isoFromNow(3, 'day'))}, not counted as your answer"`);
        expect(body.match(/not counted as your answer/g)).toHaveLength(1);
    });

    //A clock button rides on every free day, so one clock means the day gone is not drawn as free
    it('leaves a day gone out even when it was marked free', () => {
        expect(buttons(draw({ [isoFromNow(-1, 'day')]: [], [isoFromNow(1, 'day')]: [] }))).toBe(5);
    });

    //Each clock as its name and the words on it, with the drawing taken out
    const clocks = (body: string) =>
        [...body.matchAll(/<button class="clock"[^>]*aria-label="([^"]*)"[^>]*>([\s\S]*?)<\/button>/g)].map((m) => ({
            name: m[1],
            shown: m[2].replace(/<svg[\s\S]*?<\/svg>/, '').replace(/<!--.*?-->/g, '').trim(),
            drawn: m[2].includes('<svg') && m[2].includes('aria-hidden="true"')
        }));

    it('names a clock on part of a day by the hours it shows first', () => {
        const day = isoFromNow(1, 'day');
        const [clock] = clocks(draw({ [day]: [17, 18, 19, 20, 21] }));
        expect(clock.shown).toBe('5h');
        expect(clock.name).toBe(`5h, set hours for ${formatLong(day)}, free 5pm to 10pm`);
        expect(clock.drawn).toBe(true);
    });

    it('shows only the clock on a day free all of it', () => {
        const day = isoFromNow(1, 'day');
        const [clock] = clocks(draw({ [day]: [] }));
        expect(clock.shown).toBe('');
        expect(clock.name).toBe(`Set hours for ${formatLong(day)}, free all day`);
        expect(clock.drawn).toBe(true);
    });

    //Two years of days was up to 730 stops, and the arrows move between them instead
    it('is one Tab stop, on the first day that can be marked', () => {
        const body = draw();
        expect(stops(body)).toEqual([`<button class="day" aria-label="${formatLong(isoFromNow(0, 'day'))}"`]);
    });

    it('puts only the clock under that day in the tab order', () => {
        const body = draw({ [isoFromNow(0, 'day')]: [], [isoFromNow(1, 'day')]: [] });
        const inOrder = [...body.matchAll(/<button class="clock"[^>]*>/g)].filter((m) => m[0].includes('tabindex="0"'));
        expect(inOrder).toHaveLength(1);
        expect(inOrder[0][0]).toContain(formatLong(isoFromNow(0, 'day')));
    });

    //A brush left from a last visit would quietly narrow every day marked in the next
    it('starts every visit giving new days all day, with nothing to say so', () => {
        const body = draw({ [isoFromNow(1, 'day')]: [17, 18] });
        expect(body).not.toContain('New days get');
        expect(bare(body)).toMatch(silent);
    });
});

//Drawn as it opens, since showModal and every tap after it need a browser
describe('the hours picker', () => {
    const draw = (hours: number[]) => render(TimePicker, { props: { date: '2026-08-05', hours } }).body;
    const lit = (body: string) => (body.match(/aria-pressed="true"/g) || []).length;

    it('lights every hour on a day free all day', () => {
        const body = draw([]);
        expect(lit(body)).toBe(24);
        expect(body).toContain('Free all day. Tap or drag across hours to take them off.');
    });

    it('lights only the hours kept on part of a day', () => {
        const body = draw([17, 18]);
        expect(lit(body)).toBe(2);
        expect(body).toContain('Free 5pm to 7pm.');
    });
});

//The same calendar people fill in, in someone's quick view, where nothing on it is theirs to change
describe('the fill-in grid, to look at', () => {
    const day = (n: number) => isoFromNow(n, 'day');
    const body = bare(
        render(DayGrid, {
            props: { start: day(0), end: day(4), readOnly: true, selection: { [day(1)]: [], [day(2)]: [17, 18, 19, 20, 21] }, toFill: [day(3), day(4)] }
        }).body
    );

    it('has nothing to press, and nothing about pressing', () => {
        expect(body).not.toContain('<button');
        expect(body).not.toContain('Arrow keys');
        expect(body).not.toContain('role="group"');
    });

    //Whatever draws it says the days in words, since a row of bare day numbers says nothing
    it('is kept from a screen reader', () => {
        expect(body).toMatch(/<div class="grid-wrap reading" aria-hidden="true">/);
    });

    it('fills the days they are free on and dashes the ones still to answer', () => {
        expect(body.match(/<span class="day free"/g)).toHaveLength(2);
        expect(body.match(/<span class="day is-new"/g)).toHaveLength(2);
    });

    it('says the hours of a day narrowed down, and puts no clock on a day free all of it', () => {
        const clocks = [...body.matchAll(/<span class="clock">([\s\S]*?)<\/span>/g)].map((m) => m[1].replace(/<svg[\s\S]*?<\/svg>/, '').trim());
        expect(clocks).toEqual(['5h']);
    });
});
