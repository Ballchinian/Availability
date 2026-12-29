import { describe, it, expect } from 'vitest';
import { plans, plan, ahead, inWindow, post } from './server.js';
import * as db from '../../../src/db/plans/index.js';
import { announceAfter } from '../../../src/api/announce.js';
import { announceWhenEdit } from '../../../src/bot/plans/index.js';

/*
    Which of the two things the choose route does. Picking the day the plan is already on
    stays away from setPlanChosen, which wipes every vote, takes the confirmation down and
    rebuilds the invite list: editing the time must not cost a planner the round they are
    halfway through.
*/
describe('choosing the day a plan is already on', () => {
    const setPlan = (over = {}) =>
        plan({
            status: 'closed',
            chosenDate: inWindow,
            chosenTime: '19:00',
            chosenNote: 'meet at the station',
            ...over
        });

    it('edits the time without touching anything else', async () => {
        plans.set('ab12cd34ef', setPlan());
        const res = await post('/ab12cd34ef/choose', { date: inWindow, time: '20:00' });

        expect(res.status).toBe(200);
        expect(await res.json()).toMatchObject({ edited: true, changed: false, chosenTime: '20:00' });
        //The whole point: the call that clears the round is not made
        expect(db.setPlanChosen).not.toHaveBeenCalled();
    });

    /*
        What a plan is about is one field now, changed on the edit form. A note an older plan
        still holds is carried through here rather than read off the request, or moving the
        time would quietly take a line off the pin that nothing on this route is about.
    */
    it('carries a stored note through untouched', async () => {
        plans.set('ab12cd34ef', setPlan());
        await post('/ab12cd34ef/choose', { date: inWindow, time: '20:00', note: 'somewhere else' });
        expect(db.setPlanWhen).toHaveBeenCalledWith('ab12cd34ef', '20:00', 'meet at the station', { id: 'planner', name: 'Ali' });
    });

    it('refuses an update that changes nothing', async () => {
        plans.set('ab12cd34ef', setPlan());
        const res = await post('/ab12cd34ef/choose', { date: inWindow, time: '19:00' });
        expect(res.status).toBe(400);
        expect((await res.json()).error).toMatch(/Nothing changed/);
        expect(db.setPlanWhen).not.toHaveBeenCalled();
    });

    //A different day is a real move and still starts the round again
    it('still clears the round when the day actually moves', async () => {
        plans.set('ab12cd34ef', setPlan());
        const res = await post('/ab12cd34ef/choose', { date: ahead(6), time: '19:00' });

        expect(await res.json()).toMatchObject({ changed: true });
        expect(db.setPlanChosen).toHaveBeenCalled();
        expect(db.setPlanWhen).not.toHaveBeenCalled();
    });

    //A plan still collecting has no day to be already on, however the date lines up
    it('treats a first pick as a set rather than an edit', async () => {
        plans.set('ab12cd34ef', plan({ chosenDate: null }));
        await post('/ab12cd34ef/choose', { date: inWindow, time: '19:00' });
        expect(db.setPlanChosen).toHaveBeenCalled();
        expect(db.setPlanWhen).not.toHaveBeenCalled();
    });
});

describe('narrowing the list to the people who can make it', () => {
    //Nothing reaches them, and their card keeps I'm coming for a change of mind
    it('keeps anyone who said Not for me on it', async () => {
        plans.set('ab12cd34ef', plan({ participants: [{ userId: 'ann', in: true }, { userId: 'bo', in: true }, { userId: 'cy', in: false }] }));
        await post('/ab12cd34ef/choose', { date: inWindow, inviteMode: 'attending', attendingIds: ['ann'] });
        expect(db.setPlanChosen).toHaveBeenCalledWith('ab12cd34ef', inWindow, null, null, ['ann', 'cy'], { id: 'planner', name: 'Ali' });
    });
});

/*
    The request's own copy of the plan is out of date by the time a slow announcement ahead of
    it finishes, so the queue hands over a fresh one and the route has to use that.
*/
describe('queued announcements', () => {
    it('announce the plan they are handed rather than the one the request saw', async () => {
        const range = { start: ahead(1), end: ahead(20) };
        plans.set('ab12cd34ef', plan({ status: 'closed', dateRange: range, chosenDate: ahead(5), chosenTime: '19:00' }));
        await post('/ab12cd34ef/choose', { date: ahead(5), time: '20:00' });

        const [planId, label, run] = announceAfter.mock.calls.at(-1);
        expect([planId, label]).toEqual(['ab12cd34ef', 'when edit']);

        const later = plan({ status: 'closed', dateRange: range, chosenDate: ahead(5), chosenTime: '21:00' });
        await run(later);
        expect(announceWhenEdit.mock.calls.at(-1)[0]).toBe(later);
    });
});
