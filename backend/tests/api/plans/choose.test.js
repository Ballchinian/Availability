import { describe, it, expect } from 'vitest';
import { plans, plan, ahead, inWindow, post } from './server.js';
import * as db from '../../../src/db/plans/index.js';
import { announceAfter } from '../../../src/api/announce.js';
import { announceWhenEdit } from '../../../src/bot/plans/index.js';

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
        expect(db.setPlanChosen).not.toHaveBeenCalled();
    });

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

    it('still clears the round when the day actually moves', async () => {
        plans.set('ab12cd34ef', setPlan());
        const res = await post('/ab12cd34ef/choose', { date: ahead(6), time: '19:00' });

        expect(await res.json()).toMatchObject({ changed: true });
        expect(db.setPlanChosen).toHaveBeenCalled();
        expect(db.setPlanWhen).not.toHaveBeenCalled();
    });

    it('treats a first pick as a set rather than an edit', async () => {
        plans.set('ab12cd34ef', plan({ chosenDate: null }));
        await post('/ab12cd34ef/choose', { date: inWindow, time: '19:00' });
        expect(db.setPlanChosen).toHaveBeenCalled();
        expect(db.setPlanWhen).not.toHaveBeenCalled();
    });
});

describe('narrowing the list to the people who can make it', () => {
    it('keeps anyone who said Not for me on it', async () => {
        plans.set('ab12cd34ef', plan({ participants: [{ userId: 'ann', in: true }, { userId: 'bo', in: true }, { userId: 'cy', in: false }] }));
        await post('/ab12cd34ef/choose', { date: inWindow, inviteMode: 'attending', attendingIds: ['ann'] });
        expect(db.setPlanChosen).toHaveBeenCalledWith('ab12cd34ef', inWindow, null, null, ['ann', 'cy'], { id: 'planner', name: 'Ali' });
    });
});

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
