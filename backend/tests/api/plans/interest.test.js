import { describe, it, expect, beforeEach } from 'vitest';
import { session, plans, guest, stranger, asMember, visitorOf, plan, ahead, inWindow, get, post } from './server.js';
import * as db from '../../../src/db/plans/index.js';
import { markInterest } from '../../../src/bot/plans/index.js';
import { replaceAvailabilityInRange } from '../../../src/db/availability.js';
import { MAX_PARTICIPANTS } from '../../../src/lib/limits.js';

const ID = 'ab12cd34ef';
const asking = (over = {}) =>
    plans.set(ID, plan({ status: 'interest', dateRange: null, threadParentId: 'now', participants: [{ userId: 'planner', in: true }, { userId: 'guest', in: null }], ...over }));
const onPlan = (userId) => plans.get(ID).participants.find((p) => p.userId === userId);

beforeEach(() => {
    asking();
    markInterest.mockImplementation(async ({ planId, participants }, userId, name, interested) => {
        const on = participants.find((p) => p.userId === userId);
        if (!on && participants.length >= MAX_PARTICIPANTS) return null;
        const rest = participants.filter((p) => p !== on);
        plans.set(planId, { ...plans.get(planId), participants: [...rest, { ...on, userId, in: interested }] });
        return plans.get(planId);
    });
    db.setMade.mockImplementation(async ({ planId }) => ({ ...plans.get(planId), status: 'collecting' }));
});

describe("the overview of a plan only seeing who's interested", () => {
    it('has no dates, and says whether the person asking is interested', async () => {
        const res = await get(`/${ID}/compare`);
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.plan).toMatchObject({ status: 'interest', start: null, end: null });
        expect(body.freeByDate).toEqual({});
        expect(body.you.interested).toBe(true);

        session.user = guest;
        session.ctx = asMember;
        expect((await (await get(`/${ID}/compare`)).json()).you.interested).toBe(false);
    });

    it('opens to someone not on it only when it is public', async () => {
        session.user = stranger;
        session.ctx = visitorOf(stranger, ['now']);
        expect((await get(`/${ID}/compare`)).status).toBe(403);

        asking({ isPublic: true });
        const res = await get(`/${ID}/compare`);
        expect(res.status).toBe(200);
        expect((await res.json()).canJoin).toBe(true);
    });
});

describe("saying I'm interested on the site", () => {
    const say = (interested) => post(`/${ID}/interest`, { interested });

    it('puts a guest down, and takes them off again', async () => {
        session.user = guest;
        session.ctx = asMember;
        expect((await say(true)).status).toBe(200);
        expect(onPlan('guest').in).toBe(true);
        expect((await say(false)).status).toBe(200);
        expect(onPlan('guest')?.in).not.toBe(true);
    });

    it.each([['true'], [1], [null], [undefined]])('takes no answer but yes or no: %j', async (sent) => {
        expect((await say(sent)).status).toBe(400);
        expect(onPlan('planner').in).toBe(true);
    });

    describe('for someone not on it', () => {
        beforeEach(() => {
            session.user = stranger;
            session.ctx = visitorOf(stranger, ['now']);
        });

        it('is refused on a private one', async () => {
            expect((await say(true)).status).toBe(403);
            expect(onPlan('stranger')).toBeUndefined();
        });

        it('puts them on a public one', async () => {
            asking({ isPublic: true });
            expect((await say(true)).status).toBe(200);
            expect(onPlan('stranger').in).toBe(true);
        });

        it('says so when it is full', async () => {
            asking({ isPublic: true, participants: Array.from({ length: MAX_PARTICIPANTS }, (_, i) => ({ userId: `u${i}`, in: null })) });
            const res = await say(true);
            expect(res.ok).toBe(false);
            expect((await res.json()).error).toMatch(/\bfull\b/i);
            expect(onPlan('stranger')).toBeUndefined();
        });
    });

    it.each([
        ['is a plan now', { status: 'collecting', dateRange: { start: ahead(1), end: ahead(14) } }],
        ['was called off', { status: 'cancelled' }]
    ])('is refused once it %s', async (_, over) => {
        asking(over);
        session.user = guest;
        session.ctx = asMember;
        expect((await say(true)).status).toBe(409);
        expect(onPlan('guest').in).toBe(null);
    });
});

describe('making it a plan on the site', () => {
    const body = (over = {}) => ({ name: 'Camping', start: ahead(1), end: ahead(14), participantIds: ['guest', 'stranger'], ...over });
    const make = (over) => post(`/${ID}/make`, body(over));

    it.each([
        ['a window to ask about', {}, { window: { start: ahead(1), end: ahead(14) } }],
        ['its day', { announce: true, date: inWindow, time: '19:00' }, { set: true, date: inWindow, time: '19:00' }]
    ])('takes %s, and exactly the people sent', async (_, over, expected) => {
        expect((await make(over)).status).toBe(200);
        expect(db.setMade).toHaveBeenCalledTimes(1);
        const [was, form] = db.setMade.mock.calls[0];
        expect(was.planId).toBe(ID);
        expect(form).toMatchObject({ name: 'Camping', participantIds: ['guest', 'stranger'], ...expected });
    });

    it('is refused to anyone who does not run it', async () => {
        session.user = guest;
        expect((await make()).status).toBe(403);
        expect(db.setMade).not.toHaveBeenCalled();
    });

    it.each([
        ['no dates', { start: undefined, end: undefined }],
        ['nobody on it', { participantIds: [] }],
        ['no dates but interest again', { start: undefined, end: undefined, interest: true }]
    ])('is refused with %s', async (_, over) => {
        expect((await make(over)).status).toBe(400);
        expect(db.setMade).not.toHaveBeenCalled();
    });

    it('needs the planner role only to repeat', async () => {
        session.ctx = asMember;
        const day = { announce: true, date: inWindow };
        expect((await make({ ...day, repeatWeeks: 2 })).status).toBe(403);
        expect(db.setMade).not.toHaveBeenCalled();
        expect((await make(day)).status).toBe(200);
    });

    it('is refused when it is a plan already, or became one a moment before', async () => {
        db.setMade.mockResolvedValueOnce(null);
        expect((await make()).status).toBe(409);

        db.setMade.mockClear();
        plans.set(ID, plan());
        expect((await make()).status).toBe(409);
        expect(db.setMade).not.toHaveBeenCalled();
    });
});

describe("what a plan only seeing who's interested cannot do", () => {
    it.each([
        ['/choose', { date: inWindow }],
        ['/edit', { rev: 0, name: 'Renamed', start: ahead(1), end: ahead(14), participantIds: ['planner', 'guest'] }],
        ['/attendance', { userId: 'guest', status: 'coming' }],
        ['/askagain', { userId: 'guest' }],
        ['/remind', {}],
        ['/availability', { days: [] }],
        ['/vote', { vote: 'yes' }],
        ['/join', { in: false }]
    ])('is %s, which changes nothing', async (path, body) => {
        const before = structuredClone(plans.get(ID));
        expect((await post(`/${ID}${path}`, body)).status).toBe(409);

        expect(plans.get(ID)).toEqual(before);
        const reads = ['getPlan', 'getCollectingPlansForUser', 'planEdit'];
        const written = Object.entries(db).filter(([name, fn]) => !reads.includes(name) && fn.mock?.calls.length);
        expect(written.map(([name]) => name)).toEqual([]);
        expect(replaceAvailabilityInRange).not.toHaveBeenCalled();
    });

    it('does not stop it being called off', async () => {
        expect((await post(`/${ID}/cancel`)).status).toBe(200);
        expect(db.markPlanCancelled).toHaveBeenCalled();
    });
});
