import { describe, it, expect, beforeEach, vi } from 'vitest';
import { todayIn } from '../../src/lib/zones.js';
import { shiftDate } from '../../src/lib/dates.js';

const dms = [];
vi.mock('../../src/bot/client.js', () => ({
    client: {
        users: {
            fetch: async (userId) => ({
                send: async (payload) => {
                    dms.push({ userId, ...payload });
                    return { id: `dm-${userId}` };
                }
            })
        }
    }
}));
vi.mock('../../src/db/guilds.js', () => ({ getGuildConfig: vi.fn(async () => ({ guildName: 'The server' })) }));
const db = vi.hoisted(() => ({ markAllInNotified: vi.fn(async () => {}), markMostInNotified: vi.fn(async () => {}), setDmsClosed: vi.fn(async () => {}) }));
vi.mock('../../src/db/plans/index.js', async (real) => ({ ...(await real()), ...db }));
const prefs = vi.hoisted(() => ({ rows: {} }));
vi.mock('../../src/db/users.js', async (real) => ({ ...(await real()), getPlanningPrefs: vi.fn(async () => prefs.rows) }));

const { notifyHostsAnswered } = await import('../../src/bot/plans/index.js');

const ahead = (n) => shiftDate(todayIn('Europe/London'), n);
const plan = (participants, over = {}) => ({
    planId: 'p1',
    guildId: 'g1',
    name: 'Board games',
    createdBy: 'ali',
    status: 'collecting',
    timeZone: 'Europe/London',
    dateRange: { start: ahead(2), end: ahead(4) },
    allowedWeekdays: null,
    participants,
    ...over
});
const answers = { coveredUntil: ahead(10), answered: [], timeZone: 'Europe/London' };

beforeEach(() => {
    vi.clearAllMocks();
    dms.length = 0;
    prefs.rows = { bo: answers, cy: answers };
});

describe('telling whoever runs a plan that everyone is in', () => {
    it('goes once everyone is in with a calendar that answers every day, saved on this plan or not', async () => {
        await notifyHostsAnswered(plan([{ userId: 'bo', in: true }, { userId: 'cy', confirmed: true }]));

        expect(db.markAllInNotified).toHaveBeenCalledWith('p1');
        expect(dms).toHaveLength(1);
        expect(dms[0].userId).toBe('ali');
        expect(dms[0].content).toBe('**EVERYONE IS IN**\n\nEveryone has answered "Board games" in The server, so you can pick a day now.');
    });

    it('leaves out anyone who said it is not for them', async () => {
        await notifyHostsAnswered(plan([{ userId: 'bo', in: true }, { userId: 'cy', in: false }]));
        expect(dms).toHaveLength(1);
    });

    it('waits on someone who has not said', async () => {
        await notifyHostsAnswered(plan([{ userId: 'bo', in: true }, { userId: 'cy', in: null }]));
        expect(dms).toEqual([]);
    });

    it('waits on someone in with days still to fill', async () => {
        prefs.rows.cy = { ...answers, coveredUntil: ahead(3) };
        await notifyHostsAnswered(plan([{ userId: 'bo', in: true }, { userId: 'cy', in: true }]));
        expect(dms).toEqual([]);
        expect(db.markAllInNotified).not.toHaveBeenCalled();
    });

    it('says nothing once every day it asked about has gone', async () => {
        await notifyHostsAnswered(plan([{ userId: 'bo', in: true }], { dateRange: { start: ahead(-5), end: ahead(-1) } }));
        expect(dms).toEqual([]);
        expect(db.markAllInNotified).not.toHaveBeenCalled();
    });

    it('goes to everyone who runs it', async () => {
        await notifyHostsAnswered(plan([{ userId: 'bo', in: true }], { hostIds: ['ali', 'sam'] }));
        expect(dms.map((d) => d.userId).sort()).toEqual(['ali', 'sam']);
        expect(db.markAllInNotified).toHaveBeenCalledTimes(1);
    });

    it('goes once a round', async () => {
        await notifyHostsAnswered(plan([{ userId: 'bo', in: true }], { allInNotifiedAt: new Date() }));
        expect(dms).toEqual([]);
    });
});

describe('people who joined a public plan by themselves', () => {
    const open = (participants, over = {}) => plan(participants, { isPublic: true, ...over });
    const joined = (...ids) => ids.map((userId) => ({ userId, in: true, picked: false }));

    beforeEach(() => {
        prefs.rows = Object.fromEntries(['ali', 'bo', 'cy', 'ed', 'flo', 'gus'].map((id) => [id, answers]));
    });

    it('do not hold back everyone being in when they have days to fill', async () => {
        prefs.rows.ed = { ...answers, coveredUntil: ahead(3) };
        await notifyHostsAnswered(open([{ userId: 'bo', in: true }, ...joined('ed')]));
        expect(dms.map((d) => d.content)).toEqual(['**EVERYONE IS IN**\n\nEveryone has answered "Board games" in The server, so you can pick a day now.']);
    });

    it('do not make half of the people picked into most people', async () => {
        await notifyHostsAnswered(open([{ userId: 'bo', in: true }, { userId: 'di', in: null }, ...joined('ed', 'flo', 'gus')]));
        expect(dms).toEqual([]);
        expect(db.markMostInNotified).not.toHaveBeenCalled();
    });

    it('are in neither number when most people have answered', async () => {
        prefs.rows.gus = { ...answers, coveredUntil: ahead(3) };
        await notifyHostsAnswered(open([{ userId: 'bo', in: true }, { userId: 'cy', in: true }, { userId: 'di', in: null }, ...joined('ed', 'flo', 'gus')]));
        expect(dms).toHaveLength(1);
        expect(dms[0].content).toContain('2 of 3 people have answered');
    });

    it.each([
        ['picked themself', [{ userId: 'ali', in: true }]],
        ['is not on it', []]
    ])('are never reported when nobody but whoever runs it was picked, and they %s', async (_, hosts) => {
        await notifyHostsAnswered(open([...hosts, ...joined('ed', 'flo')]));
        expect(dms).toEqual([]);
        expect(db.markAllInNotified).not.toHaveBeenCalled();
        expect(db.markMostInNotified).not.toHaveBeenCalled();
    });
});

describe('telling whoever runs a plan that most people have answered', () => {
    const yes = (...ids) => ids.map((userId) => ({ userId, in: true }));
    const quiet = (...ids) => ids.map((userId) => ({ userId, in: null }));
    const out = (...ids) => ids.map((userId) => ({ userId, in: false }));

    beforeEach(() => {
        prefs.rows = Object.fromEntries(['bo', 'cy', 'di', 'ed', 'flo', 'gus'].map((id) => [id, answers]));
    });

    it('goes to each of them past half, counting neither who is out nor who has days to fill as answered', async () => {
        prefs.rows.flo = { ...answers, coveredUntil: ahead(3) };
        await notifyHostsAnswered(plan([...yes('bo', 'cy', 'di', 'flo'), ...quiet('ed'), ...out('gus')], { hostIds: ['ali', 'sam'] }));

        const text = '**MOST PEOPLE HAVE ANSWERED**\n\n3 of 5 people have answered "Board games" in The server. You can pick a day now or wait for the rest.';
        expect(dms.map((d) => [d.userId, d.content]).sort()).toEqual([['ali', text], ['sam', text]]);
        expect(db.markMostInNotified.mock.calls).toEqual([['p1']]);
        expect(db.markAllInNotified).not.toHaveBeenCalled();
    });

    it('waits at exactly half, however many are out', async () => {
        await notifyHostsAnswered(plan([...yes('bo', 'cy'), ...quiet('di', 'ed'), ...out('flo', 'gus')]));
        expect(dms).toEqual([]);
        expect(db.markMostInNotified).not.toHaveBeenCalled();
    });

    it.each([
        ['it has gone this round', { mostInNotifiedAt: new Date() }],
        ['they heard everyone was in and someone joined since', { allInNotifiedAt: new Date() }],
        ['every day it asked about has gone', { dateRange: { start: ahead(-5), end: ahead(-1) } }],
        ['the day is set', { status: 'closed', chosenDate: ahead(3) }]
    ])('says nothing once %s', async (_, over) => {
        await notifyHostsAnswered(plan([...yes('bo', 'cy', 'di'), ...quiet('ed')], over));
        expect(dms).toEqual([]);
        expect(db.markMostInNotified).not.toHaveBeenCalled();
    });

    it('still says everyone is in after having said most are', async () => {
        await notifyHostsAnswered(plan(yes('bo', 'cy', 'di'), { mostInNotifiedAt: new Date() }));
        expect(dms).toHaveLength(1);
        expect(dms[0].content).toMatch(/^\*\*EVERYONE IS IN\*\*/);
        expect(db.markAllInNotified).toHaveBeenCalledWith('p1');
    });
});
