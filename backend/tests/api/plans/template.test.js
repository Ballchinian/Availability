import { describe, it, expect } from 'vitest';
import { session, plans, guest, stranger, notPlanner, plan, get } from './server.js';

/*
    What "plan another like this" copies. The gate above covers who can ask for one, so
    these are about what comes back.
*/
describe('a plan as a template', () => {
    //Nobody else could run the new one, and the create form would only have to drop them
    it('leaves out anyone who ran it and has left the server', async () => {
        plans.set('ab12cd34ef', plan({ hostIds: ['planner', 'sam', 'guest'] }));
        const body = await (await get('/ab12cd34ef/template')).json();
        expect(body.hostIds).toEqual(['planner', 'guest']);
    });

    //Every day, which is how a plan with no restriction is stored and what the picker wants back
    it('says null rather than seven days when the plan asks about all of them', async () => {
        const body = await (await get('/ab12cd34ef/template')).json();
        expect(body.allowedWeekdays).toBe(null);
        expect(body.description).toBe('');
    });

    //Starting another like it is starting a plan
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

    it('goes to a planner on the guest list', async () => {
        session.user = guest;
        expect((await get('/ab12cd34ef/template')).status).toBe(200);
    });
});
