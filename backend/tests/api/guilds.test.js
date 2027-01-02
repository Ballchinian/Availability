import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import express from 'express';
import { todayIn } from '../../src/lib/zones.js';
import { shiftDate } from '../../src/lib/dates.js';
import { MAX_PARTICIPANTS } from '../../src/lib/limits.js';

let sessionUser = null;
let ctx = null;
const lookups = [];

vi.mock('../../src/lib/session.js', () => ({
    requireUser: (req, res, next) => {
        req.user = sessionUser;
        next();
    }
}));
vi.mock('../../src/api/context.js', () => ({ guildContext: vi.fn(async () => ctx) }));
const db = vi.hoisted(() => ({
    createPlan: vi.fn(async (fields) => ({ planId: 'ab12cd34ef', ...fields })),
    setPlanChosen: vi.fn(async (planId) => ({ planId }))
}));
vi.mock('../../src/db/plans/index.js', () => db);
const bot = vi.hoisted(() => ({ announcePlan: vi.fn(), announceSetPlan: vi.fn(), notifyHostsPicked: vi.fn() }));
vi.mock('../../src/bot/plans/index.js', () => bot);
const queued = vi.hoisted(() => ({ announceAfter: vi.fn() }));
vi.mock('../../src/api/announce.js', () => queued);
vi.mock('../../src/bot/util.js', () => ({ planUrl: (planId) => `https://site/#/plan/${planId}` }));
vi.mock('../../src/db/ratelimits.js', () => ({ takeAction: vi.fn(async () => ({ allowed: true })) }));

const { default: guildsRouter } = await import('../../src/api/routes/guilds.js');

const inServer = new Map([['ali', false], ['sam', false], ['jo', false], ['bo', false], ['robo', true]]);
const guild = {
    members: {
        cache: new Map(),
        fetch: async (id) => {
            lookups.push(id);
            if (!inServer.has(id)) throw new Error('Unknown Member');
            return { id, user: { bot: inServer.get(id) } };
        }
    }
};
const asPlanner = {
    guild,
    cfg: { guildId: 'g1', guildName: 'The server', timeZone: 'Europe/London' },
    member: { displayName: 'Ali' },
    isMember: true,
    isPlanner: true,
    canManage: false
};

const ahead = (days) => shiftDate(todayIn('Europe/London'), days);
const form = (over = {}) => ({ name: 'Board games', start: ahead(3), end: ahead(9), participantIds: ['bo'], ...over });

let server;
let base;

beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/guilds', guildsRouter);
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}/api/guilds`;
});

afterAll(() => new Promise((resolve) => server.close(resolve)));

beforeEach(() => {
    vi.clearAllMocks();
    lookups.length = 0;
    sessionUser = { id: 'ali' };
    ctx = asPlanner;
});

const start = (body) =>
    fetch(`${base}/g1/plans`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const made = () => db.createPlan.mock.calls[0][0];

describe('who runs a new plan', () => {
    it('is whoever made it, when nobody else is picked', async () => {
        expect((await start(form())).status).toBe(200);
        expect(made().hostIds).toEqual(['ali']);
    });

    it('is them and everyone they picked, in the order picked', async () => {
        await start(form({ hostIds: ['sam', 'jo'] }));
        expect(made().hostIds).toEqual(['ali', 'sam', 'jo']);
    });

    it('leaves someone picked to run it off the guest list', async () => {
        await start(form({ hostIds: ['sam'] }));
        expect(made().participantIds).toEqual(['bo']);
    });

    it('holds whoever made it once, even when the form names them', async () => {
        await start(form({ hostIds: ['sam', 'ali'] }));
        expect(made().hostIds).toEqual(['ali', 'sam']);
    });

    it('leaves out a bot and anyone not in the server', async () => {
        const res = await start(form({ hostIds: ['robo', 'gone', 'sam'] }));
        expect(made().hostIds).toEqual(['ali', 'sam']);
        expect((await res.json()).dropped).toBe(2);
    });

    it('counts someone who has left once, however many lists they were on', async () => {
        const res = await start(form({ participantIds: ['bo', 'gone'], hostIds: ['gone', 'sam'] }));
        expect(await res.json()).toMatchObject({ dropped: 1 });
    });

    it('reads anything that is not a list as nobody picked', async () => {
        await start(form({ hostIds: 'sam' }));
        expect(made().hostIds).toEqual(['ali']);
    });

    it('turns away more people than a plan can hold, without looking any of them up', async () => {
        const res = await start(form({ hostIds: Array.from({ length: MAX_PARTICIPANTS + 1 }, (_, i) => `x${i}`) }));
        expect(res.status).toBe(400);
        expect(lookups).toEqual([]);
        expect(db.createPlan).not.toHaveBeenCalled();
    });
});

describe('telling the people picked to run it', () => {
    const jobs = () => queued.announceAfter.mock.calls.map(([, label, run]) => ({ label, run }));

    it('comes after the announcement, from whoever made the plan', async () => {
        await start(form({ hostIds: ['sam'] }));
        expect(jobs().map((j) => j.label)).toEqual(['announce', 'hosts picked']);

        const current = { planId: 'ab12cd34ef', hostIds: ['ali', 'sam'] };
        await jobs()[1].run(current);
        expect(bot.notifyHostsPicked).toHaveBeenCalledWith(current, 'ali');
    });
});

describe('a repeat on a new plan', () => {
    it('is kept on a plan made with its day, as set by whoever made it', async () => {
        await start(form({ announce: true, date: ahead(5), repeatWeeks: 2 }));
        expect(made()).toMatchObject({ repeatWeeks: 2, repeatBy: { id: 'ali', name: 'Ali' } });
    });

    it('is not kept on a plan asking about dates', async () => {
        await start(form({ repeatWeeks: 2 }));
        expect(made().repeatWeeks).toBe(null);
    });
});

describe("a plan that only asks who's interested", () => {
    it('is made and announced with no dates', async () => {
        const res = await start({ name: 'Camping', interest: true, isPublic: true, participantIds: ['bo'] });
        expect(res.status).toBe(200);
        expect(await res.json()).toMatchObject({ planId: 'ab12cd34ef' });
        expect(made()).toMatchObject({ interest: true, isPublic: true, participantIds: ['bo'] });
        expect(db.setPlanChosen).not.toHaveBeenCalled();
        expect(queued.announceAfter).toHaveBeenCalled();
    });
});

describe('starting a plan without the planner role', () => {
    it('is refused', async () => {
        sessionUser = { id: 'sam' };
        ctx = { ...asPlanner, isPlanner: false, member: { displayName: 'Sam' } };

        const res = await start(form());
        expect(res.status).toBe(403);
        expect((await res.json()).error).toMatch(/planner role/);
        expect(db.createPlan).not.toHaveBeenCalled();
    });
});
