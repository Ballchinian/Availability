import { describe, it, expect, beforeEach } from 'vitest';
import { session, plans, planner, guest, stranger, plan, ahead, inWindow, get, post } from './server.js';
import * as db from '../../../src/db/plans/index.js';
import { announceAfter } from '../../../src/api/announce.js';
import { leavePlan, notifyHostsDropped, announceJoin, announceVote } from '../../../src/bot/plans/index.js';
import { getPlanningPrefs } from '../../../src/db/users.js';
import { formatDay } from '../../../src/lib/dates.js';

describe('where someone stands on the plan page', () => {
    beforeEach(() => (session.user = guest));

    it('asks if they are in, with what their calendar already answers', async () => {
        const body = await (await get('/ab12cd34ef')).json();
        expect(body).toMatchObject({ in: null, inReason: null, ask: 'Then fill in your dates.' });
        expect(body.toFill).toHaveLength(14);
    });

    it('leaves out the days their calendar answers', async () => {
        getPlanningPrefs.mockResolvedValueOnce({ guest: { coveredUntil: ahead(10), answered: [], timeZone: null } });
        const body = await (await get('/ab12cd34ef')).json();
        expect(body.toFill).toEqual([ahead(11), ahead(12), ahead(13), ahead(14)]);
        expect(body.ask).toBe(`Your calendar answers up to ${formatDay(ahead(10))}, so there are 4 days after that to fill in.`);
    });

    it('reads someone from before the question as in when they had filled in', async () => {
        plans.set('ab12cd34ef', plan({ participants: [{ userId: 'guest', confirmed: true }] }));
        expect((await (await get('/ab12cd34ef')).json()).in).toBe(true);
    });

    it('asks nothing on a plan that has its day', async () => {
        plans.set('ab12cd34ef', plan({ status: 'closed', chosenDate: inWindow }));
        expect(await (await get('/ab12cd34ef')).json()).toMatchObject({ ask: '', toFill: [] });
    });

    it('hands the new line back after a save, which answers every day of the plan', async () => {
        const saved = plan({ participants: [{ userId: 'guest', confirmed: true, in: true }] });
        db.confirmParticipant.mockResolvedValueOnce(saved);
        getPlanningPrefs
            .mockResolvedValueOnce({})
            .mockResolvedValueOnce({ guest: { answered: [{ start: ahead(1), end: ahead(14), allowedWeekdays: null }] } });

        const body = await (await post('/ab12cd34ef/availability', { days: [] })).json();
        expect(body).toMatchObject({ in: true, ask: '', toFill: [] });
    });
});

describe('count me in or not for me on the site', () => {
    beforeEach(() => {
        session.user = guest;
        //Writes the answer onto the stored plan, the way the real one does
        db.setIn.mockImplementation(async (planId, userId, value, reason) => {
            const was = plans.get(planId);
            const next = { ...was, participants: was.participants.map((p) => (p.userId === userId ? { ...p, in: value, inReason: reason } : p)) };
            plans.set(planId, next);
            return next;
        });
    });

    it('records a no with its reason, and says who was told', async () => {
        announceAfter.mockImplementationOnce(async (planId, label, run) => run(plans.get(planId)));
        announceJoin.mockResolvedValueOnce({ told: ['Ali'], missed: [] });

        const res = await post('/ab12cd34ef/join', { in: false, reason: `  ${'x'.repeat(250)}  ` });

        expect(res.status).toBe(200);
        expect(db.setIn).toHaveBeenCalledWith('ab12cd34ef', 'guest', false, 'x'.repeat(200));
        expect(announceJoin).toHaveBeenCalledWith(expect.objectContaining({ planId: 'ab12cd34ef' }), 'guest', null, 'x'.repeat(200));
        expect(await res.json()).toMatchObject({ ok: true, in: false, inReason: 'x'.repeat(200), told: ['Ali'], missed: [] });
    });

    it('hands back the line for someone now in', async () => {
        const body = await (await post('/ab12cd34ef/join', { in: true })).json();
        expect(body).toMatchObject({ in: true, ask: 'Now fill in your dates.', told: [], missed: [] });
        expect(body.toFill).toHaveLength(14);
    });

    it('drops any reason sent with a yes', async () => {
        await post('/ab12cd34ef/join', { in: true, reason: 'ignored' });
        expect(db.setIn).toHaveBeenCalledWith('ab12cd34ef', 'guest', true, null);
    });

    it('passes on where they stood before, so coming back in can be told apart', async () => {
        plans.set('ab12cd34ef', plan({ participants: [{ userId: 'guest', in: false }] }));
        announceAfter.mockImplementationOnce(async (planId, label, run) => run(plans.get(planId)));
        await post('/ab12cd34ef/join', { in: true });
        expect(announceJoin).toHaveBeenCalledWith(expect.anything(), 'guest', false, null);
    });

    it('refuses an answer that is neither', async () => {
        const res = await post('/ab12cd34ef/join', { in: 'yes' });
        expect(res.status).toBe(400);
        expect(db.setIn).not.toHaveBeenCalled();
    });

    it('refuses once the plan has its day, or has been called off', async () => {
        plans.set('ab12cd34ef', plan({ status: 'closed', chosenDate: inWindow }));
        expect((await post('/ab12cd34ef/join', { in: true })).status).toBe(409);
        plans.set('ab12cd34ef', plan({ status: 'cancelled' }));
        expect((await post('/ab12cd34ef/join', { in: true })).status).toBe(409);
        expect(db.setIn).not.toHaveBeenCalled();
    });

    it('refuses someone not on the plan', async () => {
        session.user = stranger;
        expect((await post('/ab12cd34ef/join', { in: true })).status).toBe(403);
    });
});

/*
    I'm coming or Can't make it from the overview, the same answer the DM's buttons give.
    Bo is on the day's list and has not said.
*/
describe('answering for a set day on the site', () => {
    const set = (bo = {}, over = {}) =>
        plans.set('ab12cd34ef', plan({ status: 'closed', chosenDate: inWindow, probeActive: true, participants: [{ userId: 'guest', ...bo }], ...over }));
    const queue = () => announceAfter.mockImplementationOnce(async (planId, label, run) => run(plans.get(planId)));

    beforeEach(() => {
        session.user = guest;
        set();
    });

    it('records a yes, and brings Discord in line with it', async () => {
        queue();
        const res = await post('/ab12cd34ef/vote', { vote: 'yes', reason: 'ignored' });

        expect(res.status).toBe(200);
        expect(db.recordVote).toHaveBeenCalledWith('ab12cd34ef', 'guest', 'yes', null);
        expect(announceVote).toHaveBeenCalledWith(expect.objectContaining({ planId: 'ab12cd34ef' }), 'guest', null, null);
        expect(await res.json()).toEqual({ ok: true, vote: 'yes', told: [], missed: [] });
    });

    it('records a no with its reason, and says who was told', async () => {
        queue();
        announceVote.mockResolvedValueOnce({ told: ['Ali'], missed: ['Sam'] });
        const res = await post('/ab12cd34ef/vote', { vote: 'no', reason: `  ${'x'.repeat(250)} ` });

        expect(db.recordVote).toHaveBeenCalledWith('ab12cd34ef', 'guest', 'no', 'x'.repeat(200));
        expect(await res.json()).toEqual({ ok: true, vote: 'no', told: ['Ali'], missed: ['Sam'] });
    });

    //Whoever runs the plan is only told about a no that is new
    it('passes on what they had said before', async () => {
        set({ vote: 'no' });
        queue();
        await post('/ab12cd34ef/vote', { vote: 'no' });
        expect(announceVote).toHaveBeenCalledWith(expect.anything(), 'guest', 'no', null);
    });

    it('refuses an answer that is neither', async () => {
        expect((await post('/ab12cd34ef/vote', { vote: 'maybe' })).status).toBe(400);
        expect(db.recordVote).not.toHaveBeenCalled();
    });

    it('refuses a plan with no day yet, one called off and one whose day has been', async () => {
        plans.set('ab12cd34ef', plan());
        expect((await post('/ab12cd34ef/vote', { vote: 'yes' })).status).toBe(409);
        set({}, { status: 'cancelled' });
        expect((await post('/ab12cd34ef/vote', { vote: 'yes' })).status).toBe(409);
        set({}, { chosenDate: ahead(-2) });
        expect((await post('/ab12cd34ef/vote', { vote: 'yes' })).status).toBe(409);
        expect(db.recordVote).not.toHaveBeenCalled();
    });

    it('refuses someone left off the day', async () => {
        set({ invited: false });
        const res = await post('/ab12cd34ef/vote', { vote: 'yes' });
        expect(res.status).toBe(409);
        expect((await res.json()).error).toMatch(/not on the list for this date/);
    });

    it('refuses someone not on the plan, whoever runs it included', async () => {
        session.user = planner;
        expect((await post('/ab12cd34ef/vote', { vote: 'yes' })).status).toBe(403);
        expect(db.recordVote).not.toHaveBeenCalled();
    });
});

describe('dropping out on the site', () => {
    beforeEach(() => (session.user = guest));

    it('DMs whoever runs it, the same as the button in the DM', async () => {
        notifyHostsDropped.mockResolvedValueOnce({ told: ['Ali'], missed: [] });
        const res = await post('/ab12cd34ef/leave');

        expect(res.status).toBe(200);
        expect(leavePlan).toHaveBeenCalledWith(expect.objectContaining({ planId: 'ab12cd34ef' }), 'guest', 'Bo');
        expect(notifyHostsDropped).toHaveBeenCalledWith(expect.objectContaining({ planId: 'ab12cd34ef' }), 'guest', null);
        expect(await res.json()).toEqual({ ok: true, told: ['Ali'], missed: [] });
    });

    it('claims nobody was told when telling them fell over', async () => {
        notifyHostsDropped.mockRejectedValueOnce(new Error('no database'));
        const res = await post('/ab12cd34ef/leave');

        expect(res.status).toBe(200);
        expect(await res.json()).toEqual({ ok: true, told: [], missed: [] });
    });

    it('tells nobody about someone who was never on it', async () => {
        session.user = stranger;
        const res = await post('/ab12cd34ef/leave');

        expect(res.status).toBe(403);
        expect(notifyHostsDropped).not.toHaveBeenCalled();
    });

    it('leaves a plan that is over as it was', async () => {
        plans.set('ab12cd34ef', plan({ status: 'closed', chosenDate: ahead(-2) }));
        expect((await post('/ab12cd34ef/leave')).status).toBe(409);
        plans.set('ab12cd34ef', plan({ status: 'cancelled' }));
        expect((await post('/ab12cd34ef/leave')).status).toBe(409);
        expect(leavePlan).not.toHaveBeenCalled();
    });
});
