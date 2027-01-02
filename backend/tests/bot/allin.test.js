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
const db = vi.hoisted(() => ({ markAllInNotified: vi.fn(async () => {}), setDmsClosed: vi.fn(async () => {}) }));
vi.mock('../../src/db/plans/index.js', async (real) => ({ ...(await real()), ...db }));
const prefs = vi.hoisted(() => ({ rows: {} }));
vi.mock('../../src/db/users.js', async (real) => ({ ...(await real()), getPlanningPrefs: vi.fn(async () => prefs.rows) }));

const { notifyHostsIfAllIn } = await import('../../src/bot/plans/index.js');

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
        await notifyHostsIfAllIn(plan([{ userId: 'bo', in: true }, { userId: 'cy', confirmed: true }]));

        expect(db.markAllInNotified).toHaveBeenCalledWith('p1');
        expect(dms).toHaveLength(1);
        expect(dms[0].userId).toBe('ali');
        expect(dms[0].content).toBe('**EVERYONE IS IN**\n\nEveryone has answered "Board games" in The server, so you can pick a day now.');
    });

    it('leaves out anyone who said it is not for them', async () => {
        await notifyHostsIfAllIn(plan([{ userId: 'bo', in: true }, { userId: 'cy', in: false }]));
        expect(dms).toHaveLength(1);
    });

    it('waits on someone who has not said', async () => {
        await notifyHostsIfAllIn(plan([{ userId: 'bo', in: true }, { userId: 'cy', in: null }]));
        expect(dms).toEqual([]);
    });

    it('waits on someone in with days still to fill', async () => {
        prefs.rows.cy = { ...answers, coveredUntil: ahead(3) };
        await notifyHostsIfAllIn(plan([{ userId: 'bo', in: true }, { userId: 'cy', in: true }]));
        expect(dms).toEqual([]);
        expect(db.markAllInNotified).not.toHaveBeenCalled();
    });

    it('says nothing once every day it asked about has gone', async () => {
        await notifyHostsIfAllIn(plan([{ userId: 'bo', in: true }], { dateRange: { start: ahead(-5), end: ahead(-1) } }));
        expect(dms).toEqual([]);
        expect(db.markAllInNotified).not.toHaveBeenCalled();
    });

    it('goes to everyone who runs it', async () => {
        await notifyHostsIfAllIn(plan([{ userId: 'bo', in: true }], { hostIds: ['ali', 'sam'] }));
        expect(dms.map((d) => d.userId).sort()).toEqual(['ali', 'sam']);
        expect(db.markAllInNotified).toHaveBeenCalledTimes(1);
    });

    it('goes once a round', async () => {
        await notifyHostsIfAllIn(plan([{ userId: 'bo', in: true }], { allInNotifiedAt: new Date() }));
        expect(dms).toEqual([]);
    });
});
