import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import { bare, silent } from './markup.js';
import PickPanel, { invitees } from '../../src/overview/PickPanel.svelte';
import DayCompare from '../../src/overview/DayCompare.svelte';
import type { Participant } from '../../src/site/types.js';
import type { FreePerson } from '../../src/overview/overlap.js';

/*
    The grid is the only way to a date, so it has to hold up on a plan nobody has answered.
*/
describe('picking a day nobody has answered about', () => {
    const draw = (props: Record<string, unknown> = {}) =>
        render(PickPanel, {
            props: { planId: 'ab12cd34ef', selectedDate: '2026-08-12', onsaved: async () => {}, ...props }
        }).body;

    it('still offers to set the day', () => {
        expect(draw({ inCount: 0, totalParticipants: 3 })).toContain('Set it to Wed 12 Aug 2026');
    });

    //Narrowing to the people who can make it is nought people here, and it is the default
    it('does not offer to narrow the invite list to nobody', () => {
        expect(draw({ inCount: 0, totalParticipants: 3 })).not.toContain('Just the people who can make it');
    });

    it('offers it again once somebody is free on the day', () => {
        const body = draw({
            inCount: 1,
            totalParticipants: 3,
            freeByDate: { '2026-08-12': [{ userId: 'a', hours: [] }] }
        });
        expect(body).toContain('Just the people who can make it');
    });
});

describe('the day picked', () => {
    const draw = (freeByDate: Record<string, FreePerson[]>, inCount: number) =>
        bare(render(PickPanel, { props: { planId: 'ab12cd34ef', selectedDate: '2026-08-12', inCount, freeByDate, onsaved: async () => {} } }).body);

    it('lists who is free with their hours', () => {
        expect(draw({ '2026-08-12': [{ userId: 'a', hours: [17, 18, 19] }] }, 1)).toContain('Someone: 5pm to 8pm');
    });
});

/*
    The line above the set button. Quiet mode and the invite list decide who hears about a
    date and how, and they are nowhere near each other, so what they come to together is
    the only thing worth asserting here.
*/
describe('what setting a day says it will do', () => {
    const onPlan: Participant[] = ['a', 'b', 'c'].map((userId) => ({
        userId,
        displayName: userId.toUpperCase(),
        avatarUrl: '',
        confirmed: true,
        vote: null,
        voteReason: null,
        override: null,
        invited: true
    }));

    const draw = (props: Record<string, unknown> = {}) =>
        render(PickPanel, {
            props: {
                planId: 'ab12cd34ef',
                selectedDate: '2026-08-12',
                inCount: 0,
                totalParticipants: 3,
                onsaved: async () => {},
                ...props
            }
        }).body;

    it('names the yes/no in the thread and the DMs on a plain set', () => {
        expect(draw()).toContain('Posts the yes/no in the thread, pings 3 people and DMs them the same buttons.');
    });

    //The radios and the box already show who comes off, so only the people pinged are counted
    it('counts who it pings when it narrows, and no one else', () => {
        const body = draw({ inCount: 1, freeByDate: { '2026-08-12': [{ userId: 'a', hours: [] }] } });
        expect(body).toContain('pings 1 person and DMs them the same buttons.');
        expect(body).not.toContain('come off the list');
    });

    //Nothing changing to the answers is what anyone expects, so it goes unsaid
    it('says only who hears when only the time or note is changing', () => {
        const body = draw({ participants: onPlan, chosen: { date: '2026-08-12', time: '', note: '' } });
        expect(body).toContain('DMs 3 people to say what changed.');
        expect(body).not.toContain('stand');
    });

    /*
        The list is not touched by an edit to the day it is already on, so the people free
        on that day are not a narrowing. Counting them as one had it promise fewer DMs than
        it sends.
    */
    it('counts everyone still invited on an edit, not just whoever is free that day', () => {
        const body = draw({
            participants: onPlan,
            inCount: 1,
            freeByDate: { '2026-08-12': [{ userId: 'a', hours: [] }] },
            chosen: { date: '2026-08-12', time: '', note: '' }
        });
        expect(body).toContain('DMs 3 people to say what changed');
        expect(body).not.toContain('come off the list');
    });

    //Narrowed once already, so an edit reaches the two left on the list rather than all three
    it('counts the list as it already stands when some are off it', () => {
        const body = draw({
            participants: [onPlan[0], onPlan[1], { ...onPlan[2], invited: false }],
            chosen: { date: '2026-08-12', time: '', note: '' }
        });
        expect(body).toContain('DMs 2 people to say what changed');
    });
});

/*
    Most people who have not answered just have not got round to it, and would say yes once
    there is a day, so narrowing keeps them unless the planner says otherwise.
*/
describe('keeping the people who have not answered', () => {
    const person = (userId: string, confirmed: boolean): Participant => ({
        userId,
        displayName: userId.toUpperCase(),
        avatarUrl: '',
        confirmed,
        vote: null,
        voteReason: null,
        override: null,
        invited: true
    });
    //Ann is free, Bo and Cy are not, Di and Ed never filled in
    const crowd = [person('ann', true), person('bo', true), person('cy', true), person('di', false), person('ed', false)];
    const draw = (props: Record<string, unknown> = {}) =>
        render(PickPanel, {
            props: {
                planId: 'ab12cd34ef',
                selectedDate: '2026-08-12',
                participants: crowd,
                inCount: 3,
                totalParticipants: 5,
                freeByDate: { '2026-08-12': [{ userId: 'ann', hours: [] }] },
                onsaved: async () => {},
                ...props
            }
        }).body;

    it('asks them too, ticked to start', () => {
        expect(draw()).toMatch(/<label class="check sub"><input type="checkbox"[^>]* checked[^>]*\/?> Ask the 2 who haven't answered this day too<\/label>/);
    });

    it('counts them among the people pinged', () => {
        expect(draw()).toContain('pings 3 people');
    });

    it('names them', () => {
        expect(draw()).toContain("Haven't answered this day: DI, ED.");
    });

    it('keeps them while ticked and lets them go when not', () => {
        expect(invitees(['ann'], ['di', 'ed'], true)).toEqual(['ann', 'di', 'ed']);
        expect(invitees(['ann'], ['di', 'ed'], false)).toEqual(['ann']);
    });

    it('is not there when everyone has answered', () => {
        const body = draw({ participants: crowd.slice(0, 3), totalParticipants: 3, inCount: 3 });
        expect(body).not.toContain('answered this day too');
        expect(body).not.toContain("Haven't answered");
    });

    //Editing the day the plan is already on never touches the list
    it('is not there on the day the plan is already on', () => {
        expect(draw({ chosen: { date: '2026-08-12', time: '', note: '' } })).not.toContain('answered this day too');
    });

    it('says one person in the singular', () => {
        expect(draw({ participants: crowd.slice(0, 4), totalParticipants: 4 })).toContain("Ask the 1 who hasn't answered this day too");
    });

    //Bo is in but his answer stops short of the day, and Cy said it's not for her
    it('goes by what each person has answered, and leaves anyone out off both lists', () => {
        const body = draw({
            participants: [
                { ...crowd[0], in: true },
                { ...crowd[1], in: true },
                { ...crowd[2], in: false },
                { ...crowd[3], in: null }
            ],
            inCount: 2,
            totalParticipants: 4,
            unansweredByDate: { '2026-08-12': ['bo'] }
        });
        expect(body).toContain("Haven't answered this day: BO, DI.");
        expect(body).not.toContain('Not free on this day');
        expect(body).toContain("Ask the 2 who haven't answered this day too");
        expect(body).toContain('pings 3 people');
    });

    it('never counts anyone out among the people pinged', () => {
        const withOut = [crowd[0], crowd[1], { ...crowd[2], in: false }];
        //Nobody free, so nothing to narrow to and the whole list stays on
        expect(draw({ participants: withOut, totalParticipants: 3, freeByDate: {} })).toContain('pings 2 people');
        expect(draw({ participants: withOut, totalParticipants: 3, chosen: { date: '2026-08-12', time: '', note: '' } })).toContain('DMs 2 people');
    });
});

describe('the miss slider', () => {
    const fourIn: Participant[] = ['a', 'b', 'c', 'd'].map((userId) => ({
        userId,
        displayName: userId,
        avatarUrl: '',
        confirmed: true,
        in: true,
        vote: null,
        voteReason: null,
        override: null,
        invited: true
    }));
    const draw = () =>
        render(DayCompare, {
            props: { planId: 'ab12cd34ef', start: '2026-08-01', end: '2026-08-14', participants: fourIn, totalParticipants: 4, timeZone: 'Europe/London', onsaved: async () => {} }
        }).body;

    //A name with the value in it changes every step, and some readers say the whole label again each time
    it('says its value as the value, not in its name', () => {
        const body = draw();
        expect(body).toContain('aria-valuetext="nobody"');
        expect(body).toContain('<strong aria-hidden="true">0</strong>');
    });
});

//Picking a day on the grid leaves focus on the grid, so the panel's first line is read out from there
describe('the line a picked day opens with', () => {
    const draw = (selectedDate: string | null) =>
        bare(
            render(PickPanel, {
                props: {
                    planId: 'ab12cd34ef',
                    selectedDate,
                    inCount: 1,
                    totalParticipants: 1,
                    freeByDate: { '2026-08-12': [{ userId: 'a', hours: [] }] },
                    onsaved: async () => {}
                }
            }).body
        );

    it('is being watched before any day is picked', () => {
        const body = draw(null);
        expect(body).toMatch(silent);
        expect(body).not.toContain('pick-panel');
    });
});

describe('the day picked, for a guest', () => {
    const body = bare(
        render(PickPanel, {
            props: {
                planId: 'ab12cd34ef',
                selectedDate: '2026-08-12',
                inCount: 2,
                totalParticipants: 2,
                guest: true,
                participants: ['ann', 'bo'].map((userId) => ({
                    userId,
                    displayName: userId.toUpperCase(),
                    avatarUrl: '',
                    confirmed: true,
                    in: true,
                    vote: null,
                    voteReason: null,
                    override: null,
                    invited: true
                })),
                freeByDate: { '2026-08-12': [{ userId: 'ann', hours: [17, 18, 19] }] },
                onsaved: async () => {}
            }
        }).body
    );

    it('says who is free and who is not', () => {
        expect(body).toContain('<strong>Wed 12 Aug 2026</strong>');
        expect(body).toContain('ANN: 5pm to 8pm');
        expect(body).toContain('Not free on this day: BO.');
    });

    it('stops before the time, since setting the day is for whoever runs the plan', () => {
        for (const gone of ['Time (optional)', 'Who is still invited?', 'Set it to', 'pings', '<button']) expect(body).not.toContain(gone);
    });
});
