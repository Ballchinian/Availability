import { describe, it, expect, beforeEach, vi } from 'vitest';
import { todayIn } from '../../src/lib/zones.js';
import { shiftDate } from '../../src/lib/dates.js';
import { DAILY_LIMIT } from '../../src/lib/limits.js';

vi.mock('../../src/bot/client.js', () => ({ client: {} }));
const db = vi.hoisted(() => ({
    createPlan: vi.fn(async (fields) => ({ planId: 'ab12cd34ef', ...fields })),
    setPlanChosen: vi.fn(async (planId) => ({ planId }))
}));
vi.mock('../../src/db/plans/index.js', () => db);
vi.mock('../../src/bot/plans/index.js', () => ({ announcePlan: vi.fn(), announceSetPlan: vi.fn(), notifyHostsPicked: vi.fn() }));
vi.mock('../../src/api/announce.js', () => ({ announceAfter: vi.fn() }));
const day = vi.hoisted(() => ({ used: 0 }));
vi.mock('../../src/db/ratelimits.js', () => ({
    takeAction: vi.fn(async (userId, guildId, action, limit) => {
        if (day.used >= limit) return { allowed: false, used: day.used, limit, retryAfterHours: 5 };
        day.used += 1;
        return { allowed: true, used: day.used, limit };
    }),
    refundAction: vi.fn(async () => {
        day.used -= 1;
    })
}));

const { startPlan } = await import('../../src/api/startPlan.js');

const inServer = new Map([['ali', false], ['bo', false], ['robo', true], ['beep', true]]);
const ctx = {
    guild: {
        members: {
            cache: new Map(),
            fetch: async (id) => {
                if (!inServer.has(id)) throw new Error('Unknown Member');
                return { id, user: { bot: inServer.get(id) } };
            }
        }
    },
    cfg: { guildId: 'g1', guildName: 'The server', timeZone: 'Europe/London' },
    member: { displayName: 'Ali' },
    isMember: true,
    isPlanner: true,
    canManage: false
};

const ahead = (days) => shiftDate(todayIn('Europe/London'), days);
const form = (over = {}) => ({ name: 'Board games', start: ahead(1), end: ahead(14), participantIds: ['bo'], ...over });
const refusal = (status) => ({ status, error: expect.stringMatching(/\S/) });

beforeEach(() => {
    vi.clearAllMocks();
    day.used = 0;
});

describe('startPlan', () => {
    it.each([
        ['no form at all', undefined],
        ['an empty form', {}],
        ['a blank name', form({ name: '   ' })],
        ['a start of today', form({ start: ahead(0) })],
        ['an end before the start', form({ start: ahead(5), end: ahead(4) })],
        ['dates that are not dates', form({ start: 'soon', end: 'later' })]
    ])('hands back an error instead of throwing for %s', async (_, body) => {
        expect(await startPlan(ctx, 'ali', body)).toMatchObject(refusal(400));
        expect(db.createPlan).not.toHaveBeenCalled();
    });

    it('makes the plan with the time of day asked for', async () => {
        await startPlan(ctx, 'ali', form({ timeOfDay: 'evening' }));
        expect(db.createPlan.mock.calls[0][0].timeOfDay).toBe('evening');
    });

    it.each([['asking about dates', {}], ['with its day', { announce: true, date: ahead(7) }]])('makes a plan %s public only when asked to', async (_, over) => {
        await startPlan(ctx, 'ali', form({ ...over, isPublic: true }));
        await startPlan(ctx, 'ali', form(over));
        expect(db.createPlan.mock.calls.map(([fields]) => fields.isPublic)).toEqual([true, false]);
    });

    it('sets the day as whoever starts the plan, so they count as coming', async () => {
        await startPlan(ctx, 'ali', form({ announce: true, date: ahead(7), time: '19:00' }));
        expect(db.setPlanChosen.mock.calls[0][4]).toEqual({ id: 'ali', name: 'Ali' });
    });

    it("refuses a guest list of only bots, without using up one of the day's plans", async () => {
        expect(await startPlan(ctx, 'ali', form({ participantIds: ['robo', 'beep'] }))).toMatchObject(refusal(400));
        expect(db.createPlan).not.toHaveBeenCalled();
        expect(day.used).toBe(0);
    });

    it("makes the last of the day's plans, then refuses the next with 429", async () => {
        day.used = DAILY_LIMIT - 1;

        expect((await startPlan(ctx, 'ali', form())).planId).toBe('ab12cd34ef');
        expect(await startPlan(ctx, 'ali', form())).toMatchObject(refusal(429));
        expect(db.createPlan).toHaveBeenCalledTimes(1);
    });
});
