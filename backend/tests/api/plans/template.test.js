import { describe, it, expect } from 'vitest';
import { session, plans, guest, stranger, notPlanner, visitorOf, plan, get } from './server.js';

describe('a plan as a template', () => {
    it('leaves out anyone who ran it and has left the server', async () => {
        plans.set('ab12cd34ef', plan({ hostIds: ['planner', 'sam', 'guest'] }));
        const body = await (await get('/ab12cd34ef/template')).json();
        expect(body.hostIds).toEqual(['planner', 'guest']);
    });

    it('says null rather than seven days when the plan asks about all of them', async () => {
        const body = await (await get('/ab12cd34ef/template')).json();
        expect(body.allowedWeekdays).toBe(null);
        expect(body.description).toBe('');
    });

    it('carries the time of day it looks for', async () => {
        plans.set('ab12cd34ef', plan({ timeOfDay: 'evening' }));
        expect((await (await get('/ab12cd34ef/template')).json()).timeOfDay).toBe('evening');
    });

    it('takes the planner role', async () => {
        session.ctx = notPlanner;
        const res = await get('/ab12cd34ef/template');
        expect(res.status).toBe(403);
    });

    it('is kept from a planner who is not on the plan', async () => {
        session.user = stranger;
        const res = await get('/ab12cd34ef/template');
        expect(res.status).toBe(403);
    });

    it('goes to a planner who can see a public plan without being on it, and says it is public', async () => {
        session.user = stranger;
        plans.set('ab12cd34ef', plan({ isPublic: true }));
        session.ctx = visitorOf(stranger, ['now'], { isPlanner: true });
        const res = await get('/ab12cd34ef/template');
        expect(res.status).toBe(200);
        expect((await res.json()).isPublic).toBe(true);

        session.ctx = visitorOf(stranger, [], { isPlanner: true });
        expect((await get('/ab12cd34ef/template')).status).toBe(403);
    });

    it('says a plan from before plans could be public is not', async () => {
        expect((await (await get('/ab12cd34ef/template')).json()).isPublic).toBe(false);
    });

    it('goes to a planner on the guest list', async () => {
        session.user = guest;
        expect((await get('/ab12cd34ef/template')).status).toBe(200);
    });
});
