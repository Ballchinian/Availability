import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { today, shiftDate } from '../../src/lib/dates.js';

const edits = [];

vi.mock('../../src/bot/client.js', () => ({
    client: {
        channels: {
            fetch: async () => ({
                id: 't1',
                messages: { fetch: async (id) => ({ id, edit: async ({ content }) => edits.push({ id, content }) }) }
            })
        },
        guilds: { fetch: async () => ({ members: { cache: new Map([['bo', { displayName: 'Bo' }], ['cy', { displayName: 'Cy' }]]) } }) }
    }
}));

const store = vi.hoisted(() => ({ plan: null }));
const quiet = vi.hoisted(() => ({ getPlan: vi.fn(async () => store.plan), markProbeAllYes: vi.fn(async () => {}), markAllInNotified: vi.fn(async () => {}), markMostInNotified: vi.fn(async () => {}), recordVote: vi.fn(async () => store.plan) }));
vi.mock('../../src/db/plans/index.js', async (real) => ({ ...(await real()), ...quiet }));
vi.mock('../../src/db/users.js', async (real) => ({ ...(await real()), getPlanningPrefs: vi.fn(async () => ({})) }));
vi.mock('../../src/db/guilds.js', () => ({ getGuildConfig: vi.fn(async () => ({ guildName: 'The server' })) }));

const { announceVote, announceJoin, afterLeaving, applyAttendanceMove, answersMoved, askAgain, handleVote } = await import('../../src/bot/plans/index.js');

const day = shiftDate(today(), 3);
const plan = (votes, over = {}) => ({
    planId: 'p1',
    guildId: 'g1',
    threadId: 't1',
    openerMessageId: 'op1',
    name: 'Board games',
    createdBy: 'bo',
    status: 'closed',
    probeActive: true,
    probeAllYesNotifiedAt: new Date(),
    chosenDate: day,
    dateRange: { start: day, end: day },
    timeZone: 'Europe/London',
    participants: Object.entries(votes).map(([userId, vote]) => ({ userId, vote, invited: true })),
    ...over
});

const collecting = { status: 'collecting', chosenDate: null, probeActive: false };
const threadPress = (customId) => ({ customId, user: { id: 'bo' }, inGuild: () => true, reply: async () => {} });

beforeEach(() => {
    vi.useFakeTimers();
    edits.length = 0;
});
afterEach(() => vi.useRealTimers());

describe('answers reaching the pinned post', () => {
    it('share one edit when they come close together, showing the plan as it ended up', async () => {
        store.plan = plan({ bo: 'yes', cy: null });
        await announceVote(store.plan, 'bo', null);
        store.plan = plan({ bo: 'yes', cy: 'yes' });
        await announceVote(store.plan, 'cy', null);

        await vi.advanceTimersByTimeAsync(10000);

        expect(edits).toHaveLength(1);
        expect(edits[0].content).toContain('**Coming (2):** Bo, Cy');
    });

    it('are all shown, however far apart they come', async () => {
        store.plan = plan({ bo: 'yes', cy: null });
        await announceVote(store.plan, 'bo', null);
        await vi.advanceTimersByTimeAsync(10000);
        await announceVote(store.plan, 'bo', 'yes');
        await vi.advanceTimersByTimeAsync(10000);
        expect(edits).toHaveLength(2);
    });

    it.each([
        ['someone says they are in', (p) => announceJoin(p, 'bo', null)],
        ['someone leaves', (p) => afterLeaving(p)],
        ['whoever runs it moves someone', (p) => applyAttendanceMove(p, 'waiting', 'bo')],
        ['someone presses the button in the thread', () => handleVote(threadPress('vote|yes|p1|r0'))],
        ['someone fills in their dates', () => answersMoved('bo', ['p1']), collecting],
        ['someone is asked to go over their dates again', (p) => askAgain(p, 'bo', 'Ali'), collecting]
    ])('follow when %s', async (_, happens, over = {}) => {
        store.plan = plan({ bo: null, cy: null }, over);
        await happens(store.plan);
        await vi.advanceTimersByTimeAsync(10000);
        expect(edits.map((e) => e.id)).toEqual(['op1']);
    });
});
