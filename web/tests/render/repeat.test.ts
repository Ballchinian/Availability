import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import RepeatDates from '../../src/calendar/RepeatDates.svelte';
import RepeatField from '../../src/plan-form/RepeatField.svelte';
import { repeatSeries } from '../../src/calendar/calendar.js';

/*
    The repeat calendar. It exists to draw dates instead of writing them out, so what it
    puts on screen is the only thing worth asserting.
*/
describe('the repeat dates calendar', () => {
    const series = repeatSeries({
        repeatWeeks: 2,
        dateRange: { start: '2026-08-06', end: '2026-08-06' },
        chosenDate: '2026-08-06',
        chosenTime: null
    });
    const draw = (props: Record<string, unknown>) =>
        render(RepeatDates, { props: { first: '2026-08-06', shapes: series, ...props } }).body;

    it('tells the day this plan is on apart from the ones that follow', () => {
        const body = draw({});
        expect(body).toContain('Thursday 6 August 2026, this one');
        expect(body).toContain('Thursday 20 August 2026, it comes round again');
    });

    //A month at a time is the whole reason there are arrows on it
    it('draws one month, not the whole series', () => {
        const body = draw({});
        expect(body).toContain('<p class="month">August 2026</p>');
        expect(body).not.toContain('<p class="month">September 2026</p>');
    });

    it('says the series out loud for anyone who cannot see the grid', () => {
        expect(draw({})).toContain('Thursday 3 September 2026');
    });

    /*
        What the screen after a plan is made draws for a one off: the month with its day on
        it, and none of the furniture that only earns its place once there is a series.
    */
    it('marks the day on its own for a plan that does not repeat', () => {
        const body = draw({ shapes: [] });
        expect(body).toContain('Thursday 6 August 2026, this one');
        expect(body).not.toContain('Later month');
        expect(body).not.toContain('rkey');
    });
});

/*
    The repeat picker on the form. What it has to get right is when there is a day
    for a series to count off at all: without one the sweep makes nothing, and a calendar
    drawn anyway would be promising dates from a day that does not exist.
*/
describe('the repeat picker', () => {
    const draw = (props: Record<string, unknown> = {}) => render(RepeatField, { props }).body;

    it('draws where the interval lands once there is a day to count from', () => {
        expect(draw({ weeks: 2, from: '2026-08-06' })).toContain('Thursday 20 August 2026, it comes round again');
    });

    //Nothing is made until this plan has a day of its own, so there is nothing honest to draw
    it('draws no calendar while the plan is still looking for a day', () => {
        expect(draw({ weeks: 2, from: null })).not.toContain('rcal');
    });

    it('draws no calendar for a one off', () => {
        expect(draw({ weeks: null, from: '2026-08-06' })).not.toContain('rcal');
    });

    //One of five, so a screen reader hears a group of radios and which one is picked
    it('offers the intervals as radios under a legend', () => {
        const body = draw({ weeks: 2 });
        expect(body).toContain('<legend class="lbl">Does this come round again?</legend>');
        expect(body.match(/type="radio"/g)).toHaveLength(4);
        expect(body).toMatch(/value="2" checked[^>]*\/>every other week/);
        expect(body).not.toContain('<button');
    });

    //Running a plan takes no planner role, and making plans come round again does
    it('leaves someone without the planner role only a one off', () => {
        const body = draw({ weeks: null, canStart: false });
        expect(body).toMatch(/value="1"[^>]*disabled[^>]*\/>every week/);
        expect(body).toMatch(/value="4"[^>]*disabled[^>]*\/>every 4 weeks/);
        expect(body).not.toMatch(/disabled[^>]*\/>one off/);
        expect(body).toContain('Only someone with the planner role can make it come round again.');
        expect(draw({ weeks: 2 })).not.toContain('planner role');
    });

    //A plan already coming round is not asked again, only offered the end of it
    it('says how a plan already repeating comes round, with one box to make this the last', () => {
        const body = draw({ weeks: 2, was: 2, by: 'Ali', from: '2026-08-06' });
        expect(body).toContain('<legend class="lbl">Comes round again</legend>');
        expect(body).toContain('Every other week, set by Ali.');
        expect(body).not.toContain('type="radio"');
        expect(body.match(/type="checkbox"/g)).toHaveLength(1);
        expect(body).toContain('Make this the last time it comes round');
        expect(body).not.toMatch(/type="checkbox"[^>]*checked/);
        expect(body).toContain('rcal');
    });

    it('ticks the box and draws nothing once it is the last', () => {
        const body = draw({ weeks: null, was: 2, from: '2026-08-06' });
        expect(body).toMatch(/type="checkbox"[^>]*checked/);
        expect(body).not.toContain('rcal');
    });

    //Sent back out for dates, it keeps coming round, and has no day yet to count from
    it('says a plan finding its day comes round once it has one', () => {
        expect(draw({ weeks: 1, was: 1 })).toContain('Every week, once it has a day.');
    });

    //Stopping is open to whoever runs it, planner or not
    it('lets someone without the planner role make it the last', () => {
        const body = draw({ weeks: 2, was: 2, canStart: false });
        expect(body).not.toMatch(/type="checkbox"[^>]*disabled/);
        expect(body).not.toContain('planner role');
    });
});
