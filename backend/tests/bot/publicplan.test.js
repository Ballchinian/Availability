import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ChannelType } from 'discord.js';

const created = [];

vi.mock('../../src/bot/client.js', () => {
    const thread = {
        id: 't1',
        archived: false,
        members: { add: async () => {} },
        messages: { fetch: async () => Promise.reject(new Error('Unknown Message')) },
        send: async () => ({ id: 'post1', pin: async () => {} })
    };
    //A server that will not keep threads for a week, so making one takes a second try
    const create = async (options) => {
        created.push(options);
        if (options.autoArchiveDuration === 10080) throw new Error('invalid auto archive duration');
        return thread;
    };
    return {
        client: {
            users: { fetch: async (id) => ({ send: async () => ({ id: `dm-${id}` }) }) },
            channels: { fetch: async () => thread },
            guilds: {
                fetch: async () => ({
                    name: 'The server',
                    members: { cache: new Map(), fetch: async (id) => ({ id, displayName: id }) },
                    channels: { fetch: async (id) => ({ id, threads: { create } }) }
                })
            }
        }
    };
});
const db = vi.hoisted(() => ({
    setPlanThread: vi.fn(async () => {}),
    setPlanOpener: vi.fn(async () => {}),
    setPlanCards: vi.fn(async () => {}),
    setDmsClosed: vi.fn(async () => {})
}));
vi.mock('../../src/db/plans/index.js', async (real) => ({ ...(await real()), ...db }));
vi.mock('../../src/db/users.js', async (real) => ({ ...(await real()), getPlanningPrefs: vi.fn(async () => ({})) }));
vi.mock('../../src/db/availability.js', async (real) => ({
    ...(await real()),
    getAvailabilityForUsersInRange: vi.fn(async () => []),
    getLastUpdated: vi.fn(async () => ({}))
}));

const { announcePlan } = await import('../../src/bot/plans/index.js');
const { answerLists, opener } = await import('../../src/bot/plans/opener.js');
const { shiftDate, today } = await import('../../src/lib/dates.js');

const day = (n) => shiftDate(today(), n);
const finding = (over = {}) => ({
    planId: 'ab12cd34ef',
    guildId: 'g1',
    threadId: null,
    openerMessageId: null,
    name: 'Camping',
    description: '',
    status: 'collecting',
    timeZone: 'Europe/London',
    dateRange: { start: day(1), end: day(10) },
    allowedWeekdays: null,
    chosenDate: null,
    chosenTime: null,
    probeActive: false,
    participants: [{ userId: 'bo', in: null, invited: true }],
    ...over
});
const daySet = (over = {}) => finding({ status: 'closed', chosenDate: day(5), probeActive: true, ...over });

beforeEach(() => (created.length = 0));

describe("a plan's thread", () => {
    it.each([
        ['public on a public plan', true, ChannelType.PublicThread],
        ['private on a private plan', false, ChannelType.PrivateThread],
        ['private on a plan saved before plans could be public', undefined, ChannelType.PrivateThread]
    ])('is %s, on every try at making it', async (_, isPublic, type) => {
        await announcePlan(finding({ isPublic }), { guildName: 'The server', plansChannelId: 'c2' }, 'Ali');
        expect(created.map((options) => options.type)).toEqual([type, type]);
    });
});

describe('saying anyone can join', () => {
    const BY_DAYS = 'Anyone can join by ticking their days.';
    const BY_BUTTON = "Anyone can join by pressing I'm coming.";
    const contentOf = (plan, names = {}) => opener(plan, answerLists(plan, {}, names)).content;

    it.each([
        ['ticking days while a public plan finds its day', finding({ isPublic: true }), [true, false]],
        ['the button once a public plan has its day', daySet({ isPublic: true }), [false, true]],
        ["ticking days on a private plan that began as seeing who's interested", finding({ isPublic: false, fromInterest: true }), [true, false]],
        ['nothing on a private plan finding its day', finding({ isPublic: false }), [false, false]],
        ['nothing on a private plan with its day', daySet(), [false, false]],
        ['nothing on a public plan called off while finding a day', finding({ isPublic: true, status: 'cancelled' }), [false, false]],
        ['nothing on a public plan called off with its day set', daySet({ isPublic: true, status: 'cancelled' }), [false, false]]
    ])('names %s', (_, plan, expected) => {
        const content = contentOf(plan);
        expect([content.includes(BY_DAYS), content.includes(BY_BUTTON)]).toEqual(expected);
    });

    it.each([['finding a day', finding, BY_DAYS], ['with its day', daySet, BY_BUTTON]])('still fits in one message on a crowded plan %s', (_, make, line) => {
        const ids = Array.from({ length: 200 }, (_, i) => `u${i}`);
        const names = Object.fromEntries(ids.map((id) => [id, '*'.repeat(32)]));
        const participants = ids.map((userId, i) => ({ userId, invited: true, in: i % 2 ? false : null, vote: null }));
        const content = contentOf(make({ isPublic: true, name: 'N'.repeat(90), description: 'd'.repeat(280), participants }), names);

        expect(content).toContain(line);
        expect(content.length).toBeLessThanOrEqual(2000);
    });
});
