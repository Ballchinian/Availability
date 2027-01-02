import { describe, it, expect, beforeEach, vi } from 'vitest';
import { rows } from './fakeMongo.js';
import { createPlan, getActivePlansForUser, getFinishedPlansForUser } from '../../src/db/plans/index.js';

vi.mock('../../src/db/mongo.js', async (real) => ({ ...(await real()), ...(await import('./fakeMongo.js')).mongo }));

const ids = (plans) => plans.map((p) => p.planId);

beforeEach(() => (rows.length = 0));

describe('a plan made only to see who is interested', () => {
    const make = (over = {}) => createPlan({ guildId: 'g1', name: 'Camping', createdBy: 'ali', hostIds: ['ali', 'bo'], participantIds: ['ali', 'bo', 'cy'], interest: true, ...over });
    const standing = () => Object.fromEntries(rows[0].participants.map((p) => [p.userId, p.in]));

    it('is stored with no dates, and only whoever made it interested', async () => {
        await make();
        expect(rows[0]).toMatchObject({ status: 'interest', dateRange: null });
        expect(rows[0].chosenDate ?? null).toBe(null);
        expect(standing()).toEqual({ ali: true, bo: null, cy: null });
    });

    it('does not put whoever made it on the list when they left themself off', async () => {
        await make({ participantIds: ['cy'] });
        expect(standing()).toEqual({ cy: null });
    });
});

describe('my plans', () => {
    const old = (over = {}) => ({
        planId: 'p1',
        guildId: 'g1',
        createdBy: 'ali',
        hostIds: ['ali'],
        status: 'interest',
        dateRange: null,
        chosenDate: null,
        createdAt: new Date('2024-01-01T12:00:00Z'),
        participants: [{ userId: 'bo', in: null }],
        ...over
    });
    const where = async (userId) => [ids(await getActivePlansForUser(userId, '2026-10-01')), ids(await getFinishedPlansForUser(userId, '2026-10-01'))];

    it('keep one that is years old, for everyone on it and whoever runs it, until it is called off', async () => {
        rows.push(old());
        for (const userId of ['ali', 'bo']) expect(await where(userId)).toEqual([['p1'], []]);

        rows[0].status = 'cancelled';
        for (const userId of ['ali', 'bo']) expect(await where(userId)).toEqual([[], ['p1']]);
    });
});
