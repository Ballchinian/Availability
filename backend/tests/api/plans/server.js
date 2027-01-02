import { beforeAll, afterAll, beforeEach, vi } from 'vitest';
import express from 'express';
import { PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import plansRouter from '../../../src/api/routes/plans/index.js';
import { announceAfter } from '../../../src/api/announce.js';

export const session = { user: null, ctx: null };
export const plans = new Map();
export const lookups = [];

//vi.mock runs before the rest of the file, so what it uses has to be hoisted too
const { stubs } = vi.hoisted(() => ({
    stubs: (...names) => Object.fromEntries(names.map((n) => [n, vi.fn()]))
}));

vi.mock('../../../src/lib/session.js', () => ({
    requireUser: (req, res, next) => {
        if (!session.user) return res.status(401).json({ error: 'You need to log in first.' });
        req.user = session.user;
        next();
    }
}));

vi.mock('../../../src/api/context.js', () => ({
    guildContext: vi.fn(async () => session.ctx)
}));

vi.mock('../../../src/db/plans/index.js', () => ({
    getPlan: vi.fn(async (planId) => {
        lookups.push(planId);
        return plans.get(planId) || null;
    }),
    markPlanCancelled: vi.fn(async (planId) => ({ ...plans.get(planId), status: 'cancelled' })),
    getCollectingPlansForUser: vi.fn(async () => []),
    ...stubs(
        'confirmParticipant',
        'setPlanChosen',
        'setPlanWhen',
        'setReminded',
        'setVoteReminded',
        'setAttendanceOverride',
        'setSentBack',
        'setAskedAgain',
        'setIn',
        'addPlanEvent',
        'addHost',
        'recordVote',
        'planEdit',
        'applyPlanEdit',
        'setMade'
    )
}));

vi.mock('../../../src/lib/members.js', async (real) => ({
    ...(await real()),
    listMembers: vi.fn(async () => [{ id: 'guest', username: 'bo', displayName: 'Bo', avatarUrl: '' }])
}));

vi.mock('../../../src/api/announce.js', () => stubs('announceAfter'));
vi.mock('../../../src/bot/util.js', () => stubs('threadUrl'));
vi.mock('../../../src/db/ratelimits.js', () => ({
    takeAction: vi.fn(async () => ({ allowed: true })),
    refundAction: vi.fn()
}));
vi.mock('../../../src/db/guilds.js', () => ({
    getGuildConfig: vi.fn(async () => ({ guildName: 'The server', timeZone: 'Europe/London' }))
}));
vi.mock('../../../src/db/availability.js', () => ({
    getAvailabilityInRange: vi.fn(async () => []),
    getAvailabilityForUsersInRange: vi.fn(async () => []),
    replaceAvailabilityInRange: vi.fn(async () => 0),
    getAvailabilitySummary: vi.fn(async () => ({ lastFilled: null, lastUpdatedAt: null })),
    getLastUpdated: vi.fn(async () => ({}))
}));
vi.mock('../../../src/db/users.js', () => ({
    setCoveredUntil: vi.fn(),
    getPlanningPrefs: vi.fn(async () => ({})),
    addAnswered: vi.fn()
}));
vi.mock('../../../src/bot/plans/index.js', () =>
    stubs(
        'announceOutcome',
        'announceWhenEdit',
        'remindStragglers',
        'remindVoters',
        'announceCancel',
        'leavePlan',
        'notifyHostsDropped',
        'answersMoved',
        'syncPlan',
        'applyAttendanceMove',
        'askAgain',
        'announceJoin',
        'announceVote',
        'addToPlanThread',
        'joinPlan',
        'markInterest',
        'announceEdit',
        'announceMade'
    )
);

export const planner = { id: 'planner', displayName: 'Ali' };
export const guest = { id: 'guest', displayName: 'Bo' };
export const stranger = { id: 'stranger', displayName: 'Cass' };

export const serverOf = (...here) => ({
    members: {
        cache: new Map(),
        fetch: async (id) => {
            if (!here.includes(id)) throw new Error('Unknown Member');
            return { id, displayName: id.toUpperCase(), displayAvatarURL: () => '', user: { bot: false } };
        }
    }
});

export const asPlanner = {
    guild: serverOf('planner', 'guest', 'stranger'),
    cfg: { guildId: 'g1', guildName: 'The server', timeZone: 'Europe/London' },
    member: { displayName: 'Ali' },
    isMember: true,
    isPlanner: true,
    canManage: false
};
export const asMember = { ...asPlanner, isPlanner: false };
export const notPlanner = { error: 403, message: 'You need the planner role to do that.' };

//Plans are made under channel now, and were made under channel before until /setup moved
export const visitorOf = ({ id, displayName }, sees, over = {}) => {
    const member = { id, displayName };
    const permissionsFor = (channel) => (asked) =>
        new PermissionsBitField(asked?.id === id && sees.includes(channel) ? PermissionFlagsBits.ViewChannel : PermissionFlagsBits.SendMessages);
    const cache = new Map(['now', 'before'].map((channel) => [channel, { id: channel, permissionsFor: permissionsFor(channel) }]));
    return { ...asMember, member, cfg: { ...asMember.cfg, plansChannelId: 'now' }, guild: { ...asMember.guild, channels: { cache } }, ...over };
};

export const plan = (over = {}) => ({
    planId: 'ab12cd34ef',
    guildId: 'g1',
    name: 'Board games',
    description: '',
    status: 'collecting',
    dateRange: { start: ahead(1), end: ahead(14) },
    participants: [{ userId: 'guest', confirmed: false }],
    createdBy: 'planner',
    history: [],
    ...over
});

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const ahead = (days) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return iso(d);
};
export const inWindow = ahead(5);

let server;
let base;

beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/plans', plansRouter);
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}/api/plans`;
});

afterAll(() => new Promise((resolve) => server.close(resolve)));

beforeEach(() => {
    vi.clearAllMocks();
    lookups.length = 0;
    session.user = planner;
    session.ctx = asPlanner;
    plans.clear();
    plans.set('ab12cd34ef', plan());
});

export const get = (path) => fetch(`${base}${path}`);
export const post = (path, body = {}) =>
    fetch(`${base}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body)
    });

export const runQueued = () => {
    const [planId, , run] = announceAfter.mock.calls.at(-1);
    return run(plans.get(planId));
};
