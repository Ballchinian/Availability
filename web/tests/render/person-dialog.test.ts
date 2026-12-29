import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import { bare } from './markup.js';
import PersonDialog, { daysOf, daysLine, daysSpoken } from '../../src/overview/PersonDialog.svelte';
import type { Participant } from '../../src/site/types.js';
import type { FreePerson } from '../../src/overview/overlap.js';

/*
    The quick view: one person's days on a plan still finding its day, read off what the
    overview was already sent. Bo has answered the first four days and is free on two.
*/
describe("someone's days", () => {
    const today = '2026-08-10';
    //Mon 10 to Sun 16 Aug 2026
    const asked = { start: '2026-08-10', end: '2026-08-16', allowedWeekdays: null };
    const bo: Participant = {
        userId: 'bo',
        displayName: 'BO',
        avatarUrl: '',
        confirmed: true,
        vote: null,
        voteReason: null,
        override: null,
        invited: true,
        in: true,
        standing: 'days-left',
        daysLeft: 3,
        unanswered: [['2026-08-14', '2026-08-16']]
    };
    const freeByDate: Record<string, FreePerson[]> = {
        '2026-08-11': [{ userId: 'ann', hours: [] }, { userId: 'bo', hours: [17, 18, 19, 20, 21] }],
        '2026-08-12': [{ userId: 'bo', hours: [] }],
        '2026-08-13': [{ userId: 'ann', hours: [] }]
    };
    const week = ['2026-08-10', '2026-08-11', '2026-08-12', '2026-08-13', '2026-08-14', '2026-08-15', '2026-08-16'];

    it('are the days they are free on with their hours, and the days their answer has not reached', () => {
        expect(daysOf(bo, freeByDate, asked, today)).toEqual({
            free: { '2026-08-11': [17, 18, 19, 20, 21], '2026-08-12': [] },
            left: ['2026-08-14', '2026-08-15', '2026-08-16'],
            days: week
        });
    });

    it('count from today, and keep to the weekdays a pinned plan asks about', () => {
        const weekends = { ...asked, start: '2026-08-01', end: '2026-08-31', allowedWeekdays: [0, 6] };
        const view = daysOf({ ...bo, unanswered: [['2026-08-22', '2026-08-30']] }, {}, weekends, today);
        expect(view.days).toEqual(['2026-08-15', '2026-08-16', '2026-08-22', '2026-08-23', '2026-08-29', '2026-08-30']);
        expect(view.left).toEqual(['2026-08-22', '2026-08-23', '2026-08-29', '2026-08-30']);
    });

    describe('in a line', () => {
        const free = { '2026-08-11': [], '2026-08-12': [] };

        it('say how many days they are free on once every day is answered', () => {
            expect(daysLine(week, [], free)).toBe('Free on 2 of the 7 days.');
            expect(daysLine(week, [], {})).toBe('Not free on any of the 7 days.');
            expect(daysLine(['2026-08-12'], [], free)).toBe('Free that day.');
            expect(daysLine(['2026-08-10'], [], free)).toBe('Not free that day.');
        });

        it('say where their answer stops when it stops part way', () => {
            expect(daysLine(week, week.slice(4), free)).toBe('Answered up to Thu 13 Aug, with 3 days after that still to answer.');
            expect(daysLine(week, week.slice(6), free)).toBe('Answered up to Sat 15 Aug, with 1 day after that still to answer.');
            //Nothing answered at the front, so there is no day it runs up to
            expect(daysLine(week, week.slice(0, 2), free)).toBe('2 days of the 7 still to answer.');
        });

        it('say when no day is answered yet', () => {
            expect(daysLine(week, week, free)).toBe('Still to answer all 7 days.');
            expect(daysLine(['2026-08-12'], ['2026-08-12'], {})).toBe('Still to answer that day.');
        });

        it('say nothing once every day it asked about has gone', () => {
            expect(daysLine([], [], free)).toBe('');
        });
    });

    //The calendar is hidden from a screen reader, so this is the only way one gets the days
    it('are said in words too, in runs, with the hours of a day narrowed down', () => {
        const view = daysOf(bo, freeByDate, asked, today);
        expect(daysSpoken(view.days, view.left, view.free)).toBe('Free: Tue 11 Aug, 5pm to 10pm; Wed 12 Aug. Still to answer: Fri 14 Aug to Sun 16 Aug.');
        expect(daysSpoken(week, [], { '2026-08-11': [], '2026-08-12': [], '2026-08-13': [] })).toBe('Free: Tue 11 Aug to Thu 13 Aug.');
        expect(daysSpoken(week, [], {})).toBe('');
    });

    describe('drawn', () => {
        const body = bare(render(PersonDialog, { props: { person: bo, freeByDate, asked, today, onclose: () => {} } }).body);

        //Only one month to draw, so the card stays at one month's width
        it('keep the card to one month when the plan asks about one', () => {
            expect(body).not.toContain('person-card wide');
            const long = render(PersonDialog, { props: { person: bo, freeByDate, asked: { ...asked, end: '2026-09-02' }, today, onclose: () => {} } }).body;
            expect(long).toContain('class="person-card wide"');
        });
    });
});
