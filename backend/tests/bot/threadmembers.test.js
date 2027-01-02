import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../../src/db/guilds.js', () => ({ getGuildConfig: vi.fn(), deleteGuildConfig: vi.fn(), markSetupBroken: vi.fn() }));
vi.mock('../../src/db/users.js', () => ({ getUserById: vi.fn(), forgetUser: vi.fn(), getUsersInGuild: vi.fn(), removeUserGuild: vi.fn(), addUserGuild: vi.fn() }));
vi.mock('../../src/db/availability.js', () => ({ deleteAllForUser: vi.fn() }));
vi.mock('../../src/bot/util.js', () => ({ findWritableChannel: vi.fn() }));
vi.mock('../../src/bot/client.js', () => ({ client: { user: { id: 'bot' } } }));

const store = vi.hoisted(() => ({ plan: null }));
const plans = vi.hoisted(() => ({
    getPlan: vi.fn(async () => store.plan),
    getPlanByThread: vi.fn(async () => store.plan),
    addParticipants: vi.fn(async (planId, ids) => {
        store.plan = { ...store.plan, participants: [...store.plan.participants, ...ids.map((userId) => ({ userId }))] };
        return store.plan;
    }),
    deletePlan: vi.fn(),
    deletePlansForGuild: vi.fn(),
    deletePlansUnderChannel: vi.fn(),
    removeUserFromGuildPlans: vi.fn()
}));
vi.mock('../../src/db/plans/index.js', () => plans);

const bot = vi.hoisted(() => ({
    syncPlanCards: vi.fn(),
    afterLeaving: vi.fn(),
    leavePlan: vi.fn(async (plan, userId) => {
        store.plan = { ...store.plan, participants: store.plan.participants.filter((p) => p.userId !== userId) };
    }),
    announceAddition: vi.fn(async () => {}),
    notifyHostsDropped: vi.fn(async () => {})
}));
vi.mock('../../src/bot/plans/index.js', () => bot);

const { onThreadMembersUpdate } = await import('../../src/bot/cleanup.js');

const member = (id, displayName, isBot = false) => [id, { id, displayName, user: { bot: isBot } }];
const server = new Map([
    member('al', 'Al'),
    member('bo', 'Bo'),
    member('cy', 'Cy'),
    member('di', 'Di'),
    member('bot', 'Planner', true),
    member('music', 'Music', true)
]);
const guild = { id: 'g1', members: { cache: server, fetch: async () => Promise.reject(new Error('Unknown Member')) } };

const inThread = new Map();
const thread = { id: 't1', guild, members: { cache: inThread } };
const byId = (ids) => new Map(ids.map((id) => [id, { id }]));

const join = (...ids) => {
    ids.forEach((id) => inThread.set(id, { id }));
    return onThreadMembersUpdate(byId(ids), new Map(), thread);
};
const leave = (...ids) => {
    ids.forEach((id) => inThread.delete(id));
    return onThreadMembersUpdate(new Map(), byId(ids), thread);
};
const onPlan = () => store.plan.participants.map((p) => p.userId);

beforeEach(() => {
    vi.clearAllMocks();
    inThread.clear();
    ['bot', 'al', 'bo'].forEach((id) => inThread.set(id, { id }));
    store.plan = { planId: 'p1', guildId: 'g1', threadId: 't1', status: 'collecting', chosenDate: null, hostIds: ['al'], participants: [{ userId: 'bo' }] };
});

describe('someone leaving a plan thread', () => {
    it('comes off the plan, under the name they go by in the server', async () => {
        await leave('bo');
        expect(bot.leavePlan).toHaveBeenCalledWith(expect.objectContaining({ planId: 'p1' }), 'bo', 'Bo');
        expect(onPlan()).toEqual([]);
    });

    it('is told to whoever runs the plan', async () => {
        await leave('bo');
        expect(bot.notifyHostsDropped).toHaveBeenCalledTimes(1);
        expect(bot.notifyHostsDropped).toHaveBeenCalledWith(expect.objectContaining({ planId: 'p1' }), 'bo', null);
    });

    it('still takes the next person off when telling whoever runs it fails', async () => {
        store.plan.participants = [{ userId: 'bo' }, { userId: 'cy' }];
        bot.notifyHostsDropped.mockRejectedValueOnce(new Error('no database'));
        await leave('bo', 'cy');
        expect(onPlan()).toEqual([]);
    });

    it('changes nothing for someone the plan had already let go', async () => {
        store.plan.participants = [];
        await leave('bo');
        expect(bot.leavePlan).not.toHaveBeenCalled();
        expect(bot.notifyHostsDropped).not.toHaveBeenCalled();
    });

    it('keeps the answers of someone who is straight back in', async () => {
        await Promise.all([leave('bo'), join('bo')]);
        expect(bot.leavePlan).not.toHaveBeenCalled();
        expect(onPlan()).toEqual(['bo']);
    });
});

describe('someone added to a plan thread', () => {
    it('goes on the plan and is sent the invitation, naming nobody', async () => {
        await join('cy', 'di');
        expect(onPlan()).toEqual(['bo', 'cy', 'di']);
        expect(bot.announceAddition).toHaveBeenCalledTimes(1);
        const [plan, ids, actor] = bot.announceAddition.mock.calls[0];
        expect(plan.participants.map((p) => p.userId)).toEqual(['bo', 'cy', 'di']);
        expect(ids).toEqual(['cy', 'di']);
        expect(actor).toBe('');
    });

    it.each([
        ['the bot itself', 'bot'],
        ['another bot', 'music'],
        ['whoever runs the plan', 'al'],
        ['a guest already on it', 'bo']
    ])('leaves the plan alone for %s', async (_who, id) => {
        await join(id);
        expect(onPlan()).toEqual(['bo']);
        expect(bot.announceAddition).not.toHaveBeenCalled();
    });

    it('is not invited once they are out of the thread again', async () => {
        await Promise.all([join('cy'), leave('cy')]);
        expect(bot.announceAddition).not.toHaveBeenCalled();
        expect(onPlan()).toEqual(['bo']);
    });
});

describe('the thread of a public plan', () => {
    beforeEach(() => (store.plan.isPublic = true));

    it('puts nobody on the plan and sends nobody anything when someone joins or is added', async () => {
        await join('cy');
        expect(onPlan()).toEqual(['bo']);
        expect(bot.announceAddition).not.toHaveBeenCalled();
    });

    it('still takes someone off the plan when they leave', async () => {
        await leave('bo');
        expect(onPlan()).toEqual([]);
    });
});

describe('a thread with no live plan', () => {
    it.each([
        ['no plan', () => null],
        ['a plan called off', (plan) => ({ ...plan, status: 'cancelled' })],
        ['a plan whose day has been', (plan) => ({ ...plan, status: 'closed', chosenDate: '2020-01-04', timeZone: 'Europe/London' })]
    ])('ignores people coming and going on %s', async (_what, change) => {
        store.plan = change(store.plan);
        await join('cy');
        await leave('bo');
        expect(plans.addParticipants).not.toHaveBeenCalled();
        expect(bot.leavePlan).not.toHaveBeenCalled();
    });
});
