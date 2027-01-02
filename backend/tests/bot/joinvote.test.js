import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MessageFlags, MessageFlagsBitField } from 'discord.js';
import { today, shiftDate } from '../../src/lib/dates.js';
import { MAX_PARTICIPANTS } from '../../src/lib/limits.js';

const dms = [];
const inThread = [];

vi.mock('../../src/bot/client.js', () => ({
    client: {
        users: {
            fetch: async (userId) => ({
                send: async () => {
                    dms.push(userId);
                    return { id: `dm-${userId}` };
                }
            })
        },
        channels: {
            fetch: async (id) => ({
                id,
                archived: false,
                members: { add: async (userId) => inThread.push(userId) },
                messages: { fetch: async () => Promise.reject(new Error('Unknown Message')) },
                send: async () => ({ id: 'post1' })
            })
        },
        guilds: {
            fetch: async () => ({ members: { cache: new Map(), fetch: async (id) => ({ id, displayName: id, user: { bot: false } }) } })
        }
    }
}));

const store = vi.hoisted(() => ({ plan: null }));
const db = vi.hoisted(() => ({
    getPlan: vi.fn(async () => structuredClone(store.plan)),
    addParticipants: vi.fn(async (planId, ids, by, opts = {}) => {
        store.plan.participants.push(...ids.map((userId) => ({ userId, in: null, vote: null, invited: true, ...opts })));
        return structuredClone(store.plan);
    }),
    recordVote: vi.fn(async (planId, userId, vote) => {
        const person = store.plan.participants.find((p) => p.userId === userId);
        if (person) person.vote = vote;
        return structuredClone(store.plan);
    }),
    addPlanEvent: vi.fn(async () => {}),
    markProbeAllYes: vi.fn(async () => {}),
    setPlanCards: vi.fn(async () => {}),
    setDmsClosed: vi.fn(async () => {})
}));
vi.mock('../../src/db/plans/index.js', async (real) => ({ ...(await real()), ...db }));
vi.mock('../../src/db/guilds.js', () => ({ getGuildConfig: vi.fn(async () => ({ guildName: 'The server' })) }));
vi.mock('../../src/db/users.js', () => ({ getPlanningPrefs: vi.fn(async () => ({})) }));
vi.mock('../../src/db/availability.js', () => ({
    getAvailabilityInRange: vi.fn(async () => []),
    getAvailabilityForUsersInRange: vi.fn(async () => []),
    getLastUpdated: vi.fn(async () => ({}))
}));

const { handleVote, joinPlan } = await import('../../src/bot/plans/index.js');

const day = shiftDate(today(), 3);
const crowd = (count) => Array.from({ length: count }, (_, i) => ({ userId: `u${i}`, in: null, vote: null, invited: true }));
const joiner = () => store.plan.participants.find((p) => p.userId === 'cy');

async function press(answer) {
    const click = {
        customId: `vote|${answer}|ab12cd34ef|r0`,
        message: { id: 'opener' },
        user: { id: 'cy', username: 'cy' },
        member: { id: 'cy', displayName: 'Cy' },
        inGuild: () => true,
        update: vi.fn(async () => {}),
        reply: vi.fn(async () => {}),
        deferReply: vi.fn(async () => {}),
        editReply: vi.fn(async () => {}),
        followUp: vi.fn(async () => {}),
        deleteReply: vi.fn(async () => {}),
        showModal: vi.fn(async () => {})
    };
    await handleVote(click);
    return click;
}
const isPrivate = (click) => {
    const [first] = [...click.deferReply.mock.calls, ...click.reply.mock.calls][0];
    return new MessageFlagsBitField(first.flags).has(MessageFlags.Ephemeral);
};
const said = (click) => [click.reply, click.editReply, click.followUp].flatMap((fn) => fn.mock.calls.map(([payload]) => payload.content ?? payload)).join('\n');

beforeEach(() => {
    vi.clearAllMocks();
    dms.length = 0;
    inThread.length = 0;
    store.plan = {
        planId: 'ab12cd34ef',
        guildId: 'g1',
        threadId: 't1',
        name: 'Board games',
        createdBy: 'ali',
        status: 'closed',
        isPublic: true,
        probeActive: true,
        chosenDate: day,
        dateRange: { start: day, end: day },
        timeZone: 'Europe/London',
        participants: crowd(1)
    };
});

describe("someone not on a plan pressing I'm coming in its thread", () => {
    it('goes on a public plan as coming, in the thread and with no DM', async () => {
        const click = await press('yes');
        expect(joiner()).toMatchObject({ vote: 'yes', picked: false });
        await vi.waitFor(() => expect(inThread).toEqual(['cy']));
        expect(dms).not.toContain('cy');
        expect(isPrivate(click)).toBe(true);
    });

    it('stays off a private plan', async () => {
        store.plan.isPublic = false;
        await press('yes');
        expect(joiner()).toBeUndefined();
    });

    it("goes on a private plan that began as seeing who's interested", async () => {
        Object.assign(store.plan, { isPublic: false, fromInterest: true });
        await press('yes');
        expect(joiner()).toMatchObject({ vote: 'yes', picked: false });
    });

    it('is told a public plan is full, and stays off it', async () => {
        store.plan.participants = crowd(MAX_PARTICIPANTS);
        const click = await press('yes');
        expect(said(click)).toMatch(/\bfull\b/i);
        expect(store.plan.participants).toHaveLength(MAX_PARTICIPANTS);
        expect(inThread).toEqual([]);
    });
});

describe("someone not on a public plan pressing Can't make it", () => {
    it('gets a private reply, and nothing else happens', async () => {
        const click = await press('no');
        expect(isPrivate(click)).toBe(true);
        expect(said(click)).toMatch(/\S/);
        expect(click.showModal).not.toHaveBeenCalled();
        expect(joiner()).toBeUndefined();
        expect(inThread).toEqual([]);
        expect(dms).toEqual([]);
    });
});

describe('joinPlan', () => {
    it('takes the last place, and hands back the plan with them on it', async () => {
        store.plan.participants = crowd(MAX_PARTICIPANTS - 1);
        const joined = await joinPlan(structuredClone(store.plan), 'cy', 'Cy');
        expect(joined.participants.at(-1)).toMatchObject({ userId: 'cy', picked: false });
        await vi.waitFor(() => expect(inThread).toEqual(['cy']));
    });
});
