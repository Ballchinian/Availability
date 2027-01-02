import { describe, it, expect, beforeEach } from 'vitest';
import { session, plans, guest, stranger, visitorOf, plan, ahead, inWindow, get, post } from './server.js';
import * as db from '../../../src/db/plans/index.js';
import { joinPlan, leavePlan } from '../../../src/bot/plans/index.js';
import { getPlanningPrefs } from '../../../src/db/users.js';
import { getAvailabilityForUsersInRange } from '../../../src/db/availability.js';
import { MAX_PARTICIPANTS } from '../../../src/lib/limits.js';

const ID = 'ab12cd34ef';
const open = (over = {}) => plans.set(ID, plan({ isPublic: true, threadParentId: 'before', ...over }));
const withDay = (over = {}) => open({ status: 'closed', chosenDate: inWindow, probeActive: true, ...over });
const cass = () => plans.get(ID).participants.find((p) => p.userId === 'stranger');
const marking = (over) => async (planId, userId, vote) => {
    const was = plans.get(planId);
    plans.set(planId, { ...was, participants: was.participants.map((p) => (p.userId === userId ? { ...p, ...over(vote) } : p)) });
    return plans.get(planId);
};

beforeEach(() => {
    session.user = stranger;
    session.ctx = visitorOf(stranger, ['before']);
    open();
    db.confirmParticipant.mockImplementation(marking(() => ({ confirmed: true, in: true })));
    db.recordVote.mockImplementation(marking((vote) => ({ vote })));
    joinPlan.mockImplementation(async ({ planId }, userId) => {
        const was = plans.get(planId);
        if (was.participants.length >= MAX_PARTICIPANTS) return null;
        plans.set(planId, { ...was, participants: [...was.participants, { userId, in: null, picked: false }] });
        return plans.get(planId);
    });
});

describe('opening a public plan', () => {
    const read = async (path) => {
        const res = await get(`/${ID}${path}`);
        return [res.status, (await res.json()).canJoin];
    };

    it.each(['', '/compare'])('works at /:id%s for someone who can see its channel, and says they can join', async (path) => {
        expect(await read(path)).toEqual([200, true]);

        session.user = guest;
        session.ctx = visitorOf(guest, ['before']);
        expect(await read(path)).toEqual([200, false]);
    });

    it('goes by the plans channel when the plan never wrote its own down', async () => {
        open({ threadParentId: undefined });
        session.ctx = visitorOf(stranger, ['now']);
        expect(await read('')).toEqual([200, true]);
    });

    it.each([
        ['has left the server', () => (session.ctx = visitorOf(stranger, ['before'], { member: null, isMember: false }))],
        ['can see only the channel plans are made in now', () => (session.ctx = visitorOf(stranger, ['now']))],
        ['asks after its channel was deleted', () => session.ctx.guild.channels.cache.clear()],
        ['asks about a private plan', () => open({ isPublic: false })],
        ['asks about a plan from before plans could be public', () => open({ isPublic: undefined })]
    ])('is refused, and so is joining, for someone who %s', async (_, change) => {
        change();
        expect((await get(`/${ID}`)).status).toBe(403);
        expect((await get(`/${ID}/compare`)).status).toBe(403);
        expect((await post(`/${ID}/availability`, { days: [] })).status).toBe(403);
        expect(joinPlan).not.toHaveBeenCalled();
    });

    it('lets them change nothing about it', async () => {
        for (const path of ['/choose', '/attendance', '/askagain', '/remind', '/edit', '/cancel', '/leave']) {
            expect([path, (await post(`/${ID}${path}`, { date: inWindow })).status]).toEqual([path, 403]);
        }
        expect((await get(`/${ID}/members`)).status).toBe(403);
        expect(leavePlan).not.toHaveBeenCalled();
    });
});

describe('what someone who has not joined is told', () => {
    it.each([['a planner', true], ['not a planner', false]])('leaves out who is free when and any reasons, when they are %s', async (_, isPlanner) => {
        session.ctx = visitorOf(stranger, ['before'], { isPlanner });
        open({
            guestsSeeDays: true,
            participants: [{ userId: 'guest', in: true }, { userId: 'planner', in: false, inReason: 'Hospital visit' }],
            history: [{ type: 'voided', at: new Date(), by: 'planner', byName: 'Ali', from: ahead(3), reason: 'Hospital visit' }]
        });
        getPlanningPrefs.mockResolvedValueOnce({ guest: { timeZone: 'Europe/London', coveredUntil: ahead(5), answered: [] } });
        getAvailabilityForUsersInRange.mockResolvedValueOnce([{ userId: 'guest', date: ahead(3), hours: [18, 19] }]);

        const body = await (await get(`/${ID}/compare`)).json();

        expect(body).toMatchObject({ role: 'guest', youAreIn: false, you: null, seesDays: false });
        expect(body.freeByDate[ahead(3)].map((f) => f.hours)).toEqual([[18, 19]]);
        expect(JSON.stringify(body.freeByDate)).not.toContain('guest');
        expect(body.participants.map((p) => p.unanswered)).toEqual([[], []]);
        expect(JSON.stringify(body)).not.toContain('Hospital visit');
    });
});

describe('joining a public plan on the site', () => {
    it('happens by saving dates while it is finding a day', async () => {
        const res = await post(`/${ID}/availability`, { days: [] });
        expect(res.status).toBe(200);
        expect(cass()).toMatchObject({ in: true, picked: false });
    });

    it('happens by saying yes once it has a day', async () => {
        withDay();
        const res = await post(`/${ID}/vote`, { vote: 'yes' });
        expect(res.status).toBe(200);
        expect(cass()).toMatchObject({ vote: 'yes', picked: false });
    });

    it.each([['no'], ['maybe']])('does not happen by answering %s', async (vote) => {
        withDay();
        const res = await post(`/${ID}/vote`, { vote });
        expect(res.ok).toBe(false);
        expect(cass()).toBeUndefined();
        expect(db.recordVote).not.toHaveBeenCalled();
    });

    it.each([
        ['saving dates once it has a day', withDay, '/availability', { days: [] }],
        ['saying yes before it has one', open, '/vote', { vote: 'yes' }],
        ['saving dates once it is called off', () => open({ status: 'cancelled' }), '/availability', { days: [] }]
    ])('does not happen by %s', async (_, set, path, body) => {
        set();
        expect((await post(`/${ID}${path}`, body)).status).toBe(409);
        expect(cass()).toBeUndefined();
    });

    it.each([
        ['dates', open, '/availability', { days: [] }],
        ['a yes', withDay, '/vote', { vote: 'yes' }]
    ])('is turned down for %s when the plan is full, and says so', async (_, set, path, body) => {
        set({ participants: Array.from({ length: MAX_PARTICIPANTS }, (_, i) => ({ userId: `u${i}`, in: null })) });
        const res = await post(`/${ID}${path}`, body);
        expect(res.ok).toBe(false);
        expect((await res.json()).error).toMatch(/\bfull\b/i);
        expect(cass()).toBeUndefined();
        expect(db.confirmParticipant).not.toHaveBeenCalled();
        expect(db.recordVote).not.toHaveBeenCalled();
    });
});
