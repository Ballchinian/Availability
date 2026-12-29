import { describe, it, expect } from 'vitest';
import { session, plans, lookups, guest, stranger, asMember, plan, ahead, inWindow, get, post, asPlanner } from './server.js';
import * as db from '../../../src/db/plans/index.js';
import { announceAfter } from '../../../src/api/announce.js';
import { refundAction } from '../../../src/db/ratelimits.js';
import { todayIn } from '../../../src/lib/zones.js';

//The routes that refuse to touch a cancelled plan, which is all of them bar the three below
const changing = ['/choose', '/attendance', '/askagain', '/remind', '/edit'];

describe('the plan gate', () => {
    /*
        Express runs a param callback before the route's own middleware, so the login
        check has to sit on the router rather than on each route or a logged out request
        would read a plan out of the database on its way to being refused.
    */
    it('turns a logged out request away before anything is looked up', async () => {
        session.user = null;
        const res = await get('/ab12cd34ef');
        expect(res.status).toBe(401);
        expect(lookups).toEqual([]);
    });

    it('gives a logged out request the plan name and nothing else', async () => {
        session.user = null;
        plans.set('ab12cd34ef', plan({ description: 'At mine, bring snacks' }));
        const res = await get('/ab12cd34ef/name');

        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ name: 'Board games' });
    });

    it('says so when a logged out request names a plan that is not there', async () => {
        session.user = null;
        const res = await get('/nosuchplan/name');
        expect(res.status).toBe(404);
    });

    it('answers for a plan that is not there', async () => {
        const res = await get('/nosuchplan');
        expect(res.status).toBe(404);
        expect((await res.json()).error).toMatch(/does not exist/);
    });

    it('looks the plan up once however many gates read it', async () => {
        const res = await post('/ab12cd34ef/choose', { date: inWindow });
        expect(res.status).toBe(200);
        expect(lookups).toEqual(['ab12cd34ef']);
    });

    it('lets whoever runs the plan change it with no planner role', async () => {
        session.ctx = asMember;
        const res = await post('/ab12cd34ef/choose', { date: inWindow });
        expect(res.status).toBe(200);
        expect(db.setPlanChosen).toHaveBeenCalled();
    });

    it('refuses a guest, and the route never runs', async () => {
        session.user = guest;
        const res = await post('/ab12cd34ef/choose', { date: inWindow });
        expect(res.status).toBe(403);
        expect((await res.json()).error).toMatch(/whoever runs this plan/);
        expect(db.setPlanChosen).not.toHaveBeenCalled();
    });

    //The planner role starts plans. It is no way into somebody else's.
    it('refuses a planner who does not run the plan', async () => {
        session.user = stranger;
        for (const path of [...changing, '/repair', '/cancel']) {
            const res = await post(`/ab12cd34ef${path}`, { date: inWindow });
            expect([path, res.status]).toEqual([path, 403]);
        }
        expect(db.setPlanChosen).not.toHaveBeenCalled();
        expect(db.markPlanCancelled).not.toHaveBeenCalled();
    });

    it('goes by the list of who runs it once a plan has one, not by who made it', async () => {
        plans.set('ab12cd34ef', plan({ hostIds: ['guest'] }));
        expect((await post('/ab12cd34ef/choose', { date: inWindow })).status).toBe(403);

        session.user = guest;
        expect((await post('/ab12cd34ef/choose', { date: inWindow })).status).toBe(200);
    });

    it('refuses someone who runs it and has left the server', async () => {
        session.ctx = { ...asPlanner, member: null, isMember: false, isPlanner: false };
        const res = await post('/ab12cd34ef/choose', { date: inWindow });
        expect(res.status).toBe(403);
        expect(db.setPlanChosen).not.toHaveBeenCalled();
    });

    it('refuses a plan that was called off on every route that would change one', async () => {
        plans.set('ab12cd34ef', plan({ status: 'cancelled', chosenDate: inWindow }));
        for (const path of changing) {
            const res = await post(`/ab12cd34ef${path}`, {});
            expect([path, res.status]).toEqual([path, 409]);
        }
    });

    //Or a host with no planner role could send last month's plan back out for dates as a new one
    it('refuses a plan whose day has been on every route that would change one', async () => {
        plans.set('ab12cd34ef', plan({ status: 'closed', chosenDate: ahead(-2), dateRange: { start: ahead(-10), end: ahead(10) } }));
        for (const path of [...changing, '/cancel']) {
            const res = await post(`/ab12cd34ef${path}`, { date: inWindow });
            expect([path, res.status]).toEqual([path, 409]);
        }
        expect(db.applyPlanEdit).not.toHaveBeenCalled();
        expect(db.markPlanCancelled).not.toHaveBeenCalled();
    });

    it('still changes a plan whose day is today where the server is', async () => {
        const today = todayIn('Pacific/Auckland');
        plans.set('ab12cd34ef', plan({ status: 'closed', chosenDate: today, timeZone: 'Pacific/Auckland', dateRange: { start: today, end: today } }));
        expect((await post('/ab12cd34ef/choose', { date: today, time: '20:00' })).status).toBe(200);
    });

    //The routes that deliberately go without it
    it('still reads a cancelled plan back on compare', async () => {
        plans.set('ab12cd34ef', plan({ status: 'cancelled' }));
        const res = await get('/ab12cd34ef/compare');
        expect(res.status).toBe(200);
        expect((await res.json()).plan.status).toBe('cancelled');
    });

    it('still hands a cancelled plan over as a template', async () => {
        plans.set('ab12cd34ef', plan({ status: 'cancelled' }));
        const res = await get('/ab12cd34ef/template');
        expect(res.status).toBe(200);
        expect((await res.json()).name).toBe('Board games');
    });

    it('says yes again when the plan is already cancelled', async () => {
        plans.set('ab12cd34ef', plan({ status: 'cancelled' }));
        const res = await post('/ab12cd34ef/cancel');
        expect(res.status).toBe(200);
        expect(db.markPlanCancelled).not.toHaveBeenCalled();
    });

    it('tells nobody and refunds nothing when another cancel got there first', async () => {
        db.markPlanCancelled.mockResolvedValueOnce(null);
        const res = await post('/ab12cd34ef/cancel');
        expect(res.status).toBe(200);
        expect(announceAfter).not.toHaveBeenCalled();
        expect(refundAction).not.toHaveBeenCalled();
    });

    /*
        Saving availability checks the guest list before the cancelled status, so a
        stranger is turned away rather than told the plan was called off.
    */
    it('turns a stranger away before mentioning the plan is cancelled', async () => {
        session.user = stranger;
        plans.set('ab12cd34ef', plan({ status: 'cancelled' }));
        const res = await post('/ab12cd34ef/availability', { days: [] });
        expect(res.status).toBe(403);
    });

    it('lets someone on the guest list read the plan without the planner role', async () => {
        session.user = guest;
        session.ctx = asMember;
        const res = await get('/ab12cd34ef');
        expect(res.status).toBe(200);
        expect((await res.json()).plan.name).toBe('Board games');
    });

    it('keeps the plan from someone who is not on it', async () => {
        session.user = stranger;
        const res = await get('/ab12cd34ef');
        expect(res.status).toBe(403);
    });

    //What the site goes by to send someone on a set plan to its overview
    it('says where they stand on the plan they are reading', async () => {
        session.user = guest;
        expect((await (await get('/ab12cd34ef')).json()).role).toBe('guest');

        plans.set('ab12cd34ef', plan({ hostIds: ['guest'] }));
        expect((await (await get('/ab12cd34ef')).json()).role).toBe('host');
    });
});
