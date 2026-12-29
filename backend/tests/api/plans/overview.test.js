import { describe, it, expect, beforeEach } from 'vitest';
import { session, plans, planner, guest, stranger, plan, ahead, inWindow, get, asMember } from './server.js';
import { getPlanningPrefs } from '../../../src/db/users.js';
import { getAvailabilityForUsersInRange, getLastUpdated } from '../../../src/db/availability.js';

describe('the overview', () => {
    beforeEach(() => {
        plans.set(
            'ab12cd34ef',
            plan({
                timeZone: 'Europe/London',
                participants: [
                    { userId: 'ann', confirmed: true, in: true },
                    { userId: 'bo', confirmed: false, in: true },
                    { userId: 'cy', confirmed: true, in: false, inReason: 'Away' },
                    { userId: 'di', confirmed: false, in: null }
                ]
            })
        );
        getPlanningPrefs.mockResolvedValueOnce({
            ann: { timeZone: 'Europe/London', coveredUntil: ahead(20), answered: [] },
            bo: { timeZone: 'Europe/London', coveredUntil: null, answered: [] },
            cy: { timeZone: 'Europe/London', coveredUntil: ahead(20), answered: [] }
        });
    });

    //Bo's day comes off My calendar with no answer date, so it is not an answer yet
    it('counts only people who are in, on the days their answer reaches', async () => {
        getAvailabilityForUsersInRange.mockResolvedValueOnce([
            { userId: 'ann', date: ahead(3), hours: [] },
            { userId: 'bo', date: ahead(4), hours: [] }
        ]);
        const body = await (await get('/ab12cd34ef/compare')).json();

        expect(getAvailabilityForUsersInRange.mock.calls[0][0]).toEqual(['ann', 'bo']);
        expect(body.freeByDate).toEqual({ [ahead(3)]: [{ userId: 'ann', hours: [] }] });
    });

    it('names who set a repeat, and nobody on a plan that does not repeat', async () => {
        plans.set('ab12cd34ef', { ...plans.get('ab12cd34ef'), repeatWeeks: 2, repeatBy: { id: 'planner', name: 'Ali' } });
        expect((await (await get('/ab12cd34ef/compare')).json()).plan.repeatBy).toBe('Ali');
        plans.set('ab12cd34ef', { ...plans.get('ab12cd34ef'), repeatWeeks: null });
        expect((await (await get('/ab12cd34ef/compare')).json()).plan.repeatBy).toBe(null);
    });

    it('hands the edit form the version it opened on, who made the plan and who runs it', async () => {
        plans.set('ab12cd34ef', { ...plans.get('ab12cd34ef'), rev: 4, hostIds: ['planner', 'gone'] });
        const body = await (await get('/ab12cd34ef/compare')).json();
        expect(body.plan).toMatchObject({ rev: 4, createdBy: 'planner' });
        expect(body.hostIds).toEqual(['planner']);
    });

    it('says where each person stands', async () => {
        const body = await (await get('/ab12cd34ef/compare')).json();
        const by = Object.fromEntries(body.participants.map((p) => [p.userId, p]));

        expect(by.ann).toMatchObject({ in: true, standing: 'done', daysLeft: 0, coveredUntil: ahead(20), unanswered: [] });
        expect(by.bo).toMatchObject({ in: true, standing: 'no-dates', daysLeft: 14, unanswered: [[ahead(1), ahead(14)]] });
        expect(by.cy).toMatchObject({ in: false, inReason: 'Away', standing: 'out', unanswered: [] });
        expect(by.di).toMatchObject({ in: null, standing: 'not-said', coveredUntil: null });
    });
});

/*
    The same route for a guest. They see where everyone stands, and none of what a host
    works from: reasons, calls made on the board, who moved whom, whose DMs are closed.
*/
describe('what a guest is shown on the overview', () => {
    const named = {
        ...asMember,
        guild: { members: { fetch: async (id) => ({ displayName: id.toUpperCase(), displayAvatarURL: () => '' }) } }
    };
    const london = { timeZone: 'Europe/London', coveredUntil: ahead(20), answered: [] };
    const on = (over = {}) =>
        plans.set(
            'ab12cd34ef',
            plan({
                timeZone: 'Europe/London',
                hostIds: ['planner', 'sam'],
                participants: [
                    { userId: 'guest', in: true },
                    { userId: 'ann', in: true, sentBack: { byName: 'Ali', was: { in: true } }, dmsClosed: true },
                    { userId: 'cy', in: false, inReason: 'Away' }
                ],
                history: [{ type: 'voided', at: new Date(), by: 'planner', byName: 'Ali', from: ahead(3), reason: 'Rain' }],
                ...over
            })
        );
    const read = async () => (await get('/ab12cd34ef/compare')).json();
    const byId = (body) => Object.fromEntries(body.participants.map((p) => [p.userId, p]));

    beforeEach(() => {
        session.user = guest;
        session.ctx = named;
        on();
    });

    it('is read with no planner role, and says where they stand on it', async () => {
        const res = await get('/ab12cd34ef/compare');
        expect(res.status).toBe(200);
        expect(await res.json()).toMatchObject({ role: 'guest', isPlanner: false, youAreIn: true });
    });

    it('is kept from someone who is not on the plan, planner or not', async () => {
        session.user = stranger;
        session.ctx = { ...named, isPlanner: true };
        const res = await get('/ab12cd34ef/compare');
        expect(res.status).toBe(403);
        expect((await res.json()).error).toMatch(/not on this plan/);
    });

    it('is kept from someone who has left the server', async () => {
        session.ctx = { ...named, isMember: false };
        expect((await get('/ab12cd34ef/compare')).status).toBe(403);
    });

    it('names whoever runs it, and keeps their ids for whoever runs it', async () => {
        const body = await read();
        expect(body.hosts).toEqual(['PLANNER', 'SAM']);
        expect(body.hostIds).toBeUndefined();
    });

    it('leaves out the reasons and everything a host works from', async () => {
        getLastUpdated.mockResolvedValueOnce({ ann: new Date('2026-09-28T10:00:00Z') });
        const body = await read();
        const by = byId(body);

        expect(by.cy).toMatchObject({ in: false, standing: 'out', inReason: null });
        expect(by.ann).toMatchObject({ standing: 'no-dates', sentBack: null, dmsClosed: false, updatedAt: null, coveredUntil: null });
        expect(body.history[0]).toMatchObject({ type: 'voided', byName: 'Ali' });
        expect(body.history[0]).not.toHaveProperty('reason');
        //Never asked for, so the answer queued above is still there for the host below
        expect(getLastUpdated).not.toHaveBeenCalled();

        session.user = planner;
        const full = await read();
        expect(byId(full).cy.inReason).toBe('Away');
        expect(byId(full).ann).toMatchObject({ sentBack: { byName: 'Ali' }, dmsClosed: true, updatedAt: '2026-09-28T10:00:00.000Z' });
        expect(full.history[0].reason).toBe('Rain');
        expect(full.role).toBe('host');
    });

    //Their column on the board is the call, and whether it was their own answer is the host's business
    it('folds a call made on the board into where the person stands', async () => {
        on({
            status: 'closed',
            chosenDate: inWindow,
            participants: [{ userId: 'guest', vote: 'no', voteReason: 'Working', override: 'yes' }, { userId: 'ann', vote: 'yes' }]
        });
        const body = await read();
        expect(byId(body).guest).toMatchObject({ vote: 'yes', voteReason: null, override: null });
        expect(body.you).toEqual({ vote: 'no', invited: true });
    });

    describe('and the days', () => {
        beforeEach(() => {
            getPlanningPrefs.mockResolvedValueOnce({ guest: london, ann: london });
            getAvailabilityForUsersInRange.mockResolvedValueOnce([
                { userId: 'guest', date: ahead(3), hours: [] },
                { userId: 'ann', date: ahead(3), hours: [18, 19] },
                { userId: 'ann', date: ahead(4), hours: [] }
            ]);
        });

        it('come by name on a plan made since guests could see them', async () => {
            on({ guestsSeeDays: true });
            const body = await read();

            expect(body.seesDays).toBe(true);
            expect(body.freeByDate[ahead(3)]).toEqual([{ userId: 'guest', hours: [] }, { userId: 'ann', hours: [18, 19] }]);
            expect(byId(body).ann.unanswered).toEqual([[ahead(1), ahead(14)]]);
            expect(body).not.toHaveProperty('unansweredCounts');
        });

        //People on those answered expecting only the planner to see
        it('come as counts, with no names, on a plan from before', async () => {
            const body = await read();

            expect(body.seesDays).toBe(false);
            expect(body.freeByDate).toEqual({
                [ahead(3)]: [{ userId: 'free0', hours: [] }, { userId: 'free1', hours: [18, 19] }],
                [ahead(4)]: [{ userId: 'free0', hours: [] }]
            });
            expect(body.participants.map((p) => p.unanswered)).toEqual([[], [], []]);
            //Ann was sent back, so every day is still hers to answer, bar the two she shows as free on
            expect(Object.keys(body.unansweredCounts)).toHaveLength(12);
            expect(body.unansweredCounts[ahead(1)]).toBe(1);
            expect(body.unansweredCounts).not.toHaveProperty(ahead(3));
        });

        it('come by name to whoever runs it, on a plan of any age', async () => {
            session.user = planner;
            const body = await read();
            expect(body.seesDays).toBe(true);
            expect(body.freeByDate[ahead(4)]).toEqual([{ userId: 'ann', hours: [] }]);
        });
    });
});
