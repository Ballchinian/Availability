import { describe, it, expect, beforeEach, vi } from 'vitest';
import { today, shiftDate } from '../../src/lib/dates.js';

const store = vi.hoisted(() => ({ plan: null }));
vi.mock('../../src/db/plans/index.js', () => ({
    getPlan: vi.fn(async () => store.plan),
    getPlanByThread: vi.fn(),
    getOpenPlansForUser: vi.fn(),
    getCollectingPlansForUser: vi.fn(async () => [{ planId: 'other' }]),
    confirmParticipant: vi.fn(async () => store.plan)
}));
const saved = vi.hoisted(() => ({ replaceAvailabilityInRange: vi.fn(async () => 0), getAvailabilityInRange: vi.fn(async () => []) }));
vi.mock('../../src/db/availability.js', () => saved);
vi.mock('../../src/db/guilds.js', () => ({ getGuildConfig: vi.fn() }));
const users = vi.hoisted(() => ({ addAnswered: vi.fn(async () => []), getPlanningPrefs: vi.fn(async () => ({})) }));
vi.mock('../../src/db/users.js', () => users);
vi.mock('../../src/bot/plans/index.js', () => ({
    answersMoved: vi.fn(),
    setDayReply: vi.fn(() => ({ content: 'The day and the yes/no', components: [] }))
}));
vi.mock('../../src/bot/util.js', () => ({ planUrl: () => 'https://example.test/plan' }));

const { handleFree, handleFreeComponent } = await import('../../src/bot/availability.js');
const { getPlanByThread } = await import('../../src/db/plans/index.js');
const { getGuildConfig } = await import('../../src/db/guilds.js');

const day = (n) => shiftDate(today(), n);
const window = (start, end) => ({
    planId: 'ab12cd34ef',
    name: 'Board games',
    status: 'collecting',
    dateRange: { start: day(start), end: day(end) },
    allowedWeekdays: null,
    participants: [{ userId: 'bo' }]
});

function pick(customId, values = []) {
    return { customId, values, user: { id: 'bo' }, inGuild: () => true, update: vi.fn(async () => {}) };
}

beforeEach(() => {
    vi.clearAllMocks();
    store.plan = window(10, 20);
});

describe('a list drawn before it went a week at a time', () => {
    it.each([`free|day|ab12cd34ef|0|${day(10)}|${day(20)}`, `free|all|ab12cd34ef|${day(10)}|${day(20)}`, `free|none|ab12cd34ef|${day(10)}|${day(20)}`])('saves nothing from %s', async (id) => {
        await handleFreeComponent(pick(id, [day(12)]));
        expect(saved.replaceAvailabilityInRange).not.toHaveBeenCalled();
    });
});

describe("a plan only seeing who's interested", () => {
    it('answers /free in its thread by saying there are no dates yet', async () => {
        store.plan = { ...window(10, 20), status: 'interest', dateRange: null };
        getGuildConfig.mockResolvedValueOnce({ setupComplete: true });
        getPlanByThread.mockResolvedValueOnce(store.plan);
        const run = { inGuild: () => true, guildId: 'g1', channelId: 't1', user: { id: 'cy' }, reply: vi.fn(async () => {}) };

        await handleFree(run);

        expect(run.reply).toHaveBeenCalledTimes(1);
        const [payload] = run.reply.mock.calls[0];
        expect(payload.content).toMatch(/no dates/i);
        expect(payload.components ?? []).toEqual([]);
    });
});

describe('a plan that has its day', () => {
    beforeEach(() => {
        store.plan = { ...window(10, 20), status: 'closed', chosenDate: day(12) };
    });

    it('answers /free in its thread with the yes/no and no day picker', async () => {
        getGuildConfig.mockResolvedValueOnce({ setupComplete: true });
        getPlanByThread.mockResolvedValueOnce(store.plan);
        const run = { inGuild: () => true, guildId: 'g1', channelId: 't1', user: { id: 'bo' }, reply: vi.fn(async () => {}) };

        await handleFree(run);

        expect(run.reply).toHaveBeenCalledWith(expect.objectContaining({ content: 'The day and the yes/no', flags: expect.any(Number) }));
    });
});
