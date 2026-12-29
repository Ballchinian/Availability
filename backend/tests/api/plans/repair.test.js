import { describe, it, expect } from 'vitest';
import { plans, plan, post } from './server.js';
import { syncPlan } from '../../../src/bot/plans/index.js';

/*
    announceAfter runs the Discord side after the response and only logs a failure, so an
    outage leaves the plan set, the database right and nothing sent. This is the retry.
*/
describe('fixing up Discord by hand', () => {
    const held = (n) =>
        Array.from({ length: n }, (_, i) => ({ userId: `p${i}`, confirmed: false, cardMessageId: `m${i}` }));

    it('says how many DMs it managed against how many are out there', async () => {
        plans.set('ab12cd34ef', plan({ threadId: 't1', participants: held(3) }));
        syncPlan.mockResolvedValue(2);

        const res = await post('/ab12cd34ef/repair');

        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ ok: true, cards: 2, holders: 3, thread: true });
    });

    //Nobody has a card on a plan whose DMs all went out before the bot started remembering them
    it('counts nobody when nobody is holding one', async () => {
        plans.set('ab12cd34ef', plan({ participants: [{ userId: 'guest', confirmed: false }] }));
        syncPlan.mockResolvedValue(0);

        expect(await (await post('/ab12cd34ef/repair')).json()).toMatchObject({ cards: 0, holders: 0, thread: false });
    });

    //The one case this is for: saying it worked when Discord never answered would be worse than useless
    it('admits it when Discord will not answer', async () => {
        syncPlan.mockRejectedValue(new Error('discord is down'));
        const res = await post('/ab12cd34ef/repair');

        expect(res.status).toBe(502);
        expect((await res.json()).error).toMatch(/would not answer/);
    });
});
