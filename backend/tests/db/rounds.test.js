import { describe, it, expect, beforeEach, vi } from 'vitest';

const store = vi.hoisted(() => ({ plan: null, writes: [], bulk: [] }));

vi.mock('../../src/db/mongo.js', async (real) => ({
    ...(await real()),
    col: () => ({
        findOne: async () => store.plan,
        insertOne: async (doc) => store.writes.push({ doc }),
        updateOne: async (filter, update, options) => store.writes.push({ filter, update, options }),
        bulkWrite: async (ops) => store.bulk.push(...ops)
    })
}));

const { roundFor, setPlanChosen, createPlan, markMostInNotified, markAllInNotified } = await import('../../src/db/plans/index.js');

const SAT = '2026-09-12';
const SUN = '2026-09-13';

const onDay = (date, over = {}) => ({
    planId: 'p1',
    status: 'closed',
    chosenDate: date,
    allowedWeekdays: null,
    round: 1,
    participants: [
        { userId: 'ali', vote: 'yes', voteReason: null, votedAt: 'then', override: null },
        { userId: 'bo', vote: 'no', voteReason: 'away', votedAt: 'then', override: null },
        { userId: 'cass', vote: null, override: 'yes' },
        { userId: 'di', vote: null, override: null }
    ],
    ...over
});

beforeEach(() => {
    store.plan = null;
    store.writes.length = 0;
    store.bulk.length = 0;
});

describe('roundFor', () => {
    it('starts a new round for a new day and keeps the answers for the old one', () => {
        const turn = roundFor(onDay(SAT), SUN);

        expect(turn.round).toBe(2);
        expect(turn.restore).toEqual([]);
        expect(turn.pastVotes).toHaveLength(1);
        expect(turn.pastVotes[0]).toMatchObject({ date: SAT, round: 1 });
        expect(turn.pastVotes[0].votes.map((v) => v.userId)).toEqual(['ali', 'bo', 'cass']);
        expect(turn.pastVotes[0].votes[1]).toEqual({ userId: 'bo', vote: 'no', voteReason: 'away', votedAt: 'then', override: null });
    });

    it('gives a day moved back to its old round and its answers', () => {
        const away = roundFor(onDay(SAT), SUN);
        const back = roundFor({ ...onDay(SUN, { round: away.round, lastRound: away.lastRound }), pastVotes: away.pastVotes }, SAT);

        expect(back.round).toBe(1);
        expect(back.restore.map((v) => v.userId)).toEqual(['ali', 'bo', 'cass']);
        expect(back.pastVotes.map((d) => d.date)).toEqual([SUN]);
        expect(back.lastRound).toBe(2);
    });

    it('numbers a new day past every round there has been, after a move back', () => {
        const plan = onDay(SAT, { round: 1, lastRound: 2, pastVotes: [{ date: SUN, round: 2, votes: [] }] });
        expect(roundFor(plan, '2026-09-19').round).toBe(3);
    });

    it('reads a plan from before rounds as round 0, so its first move is round 1', () => {
        const turn = roundFor(onDay(SAT, { round: undefined }), SUN);
        expect(turn.round).toBe(1);
        expect(turn.pastVotes[0].round).toBe(0);
    });

    it('keeps the last three days', () => {
        const pastVotes = ['2026-09-01', '2026-09-02', '2026-09-03'].map((date, i) => ({ date, round: i + 1, votes: [] }));
        const turn = roundFor(onDay(SAT, { round: 4, pastVotes }), SUN);
        expect(turn.pastVotes.map((d) => d.date)).toEqual(['2026-09-02', '2026-09-03', SAT]);
    });

    it('starts a brand new plan on round 1', () => {
        expect(roundFor(null, SAT)).toEqual({ round: 1, lastRound: 1, pastVotes: [], restore: [] });
    });
});

describe('moving the day', () => {
    it('writes the round with the day and puts back the answers a day moved back to had', async () => {
        store.plan = onDay(SUN, { round: 2, lastRound: 2, pastVotes: [{ date: SAT, round: 1, votes: [{ userId: 'ali', vote: 'yes', voteReason: null, votedAt: 'then', override: null }] }] });

        await setPlanChosen('p1', SAT);

        expect(store.writes[0].update.$set).toMatchObject({ chosenDate: SAT, round: 1, lastRound: 2 });
        expect(store.writes[0].update.$set.pastVotes.map((d) => d.date)).toEqual([SUN]);
        expect(store.bulk).toHaveLength(1);
        expect(store.bulk[0].updateOne.filter).toEqual({ planId: 'p1', 'participants.userId': 'ali' });
        expect(store.bulk[0].updateOne.update.$set['participants.$.vote']).toBe('yes');
    });

    it('asks everyone, whoever was moved back or left off the last day', async () => {
        store.plan = onDay(SAT);
        await setPlanChosen('p1', SUN);
        expect(store.writes[0].update.$set).toMatchObject({
            probeActive: true,
            'participants.$[].sentBack': null,
            'participants.$[].invited': true
        });
    });

    it('puts nothing back on a day the plan has not been on', async () => {
        store.plan = onDay(SAT);
        await setPlanChosen('p1', SUN);
        expect(store.bulk).toEqual([]);
    });
});

describe('the answer of whoever sets the day', () => {
    const set = (by) => setPlanChosen('p1', SAT, '19:00', null, by);
    const written = () => store.bulk.map(({ updateOne: { filter, update } }) => [filter['participants.userId'], update.$set['participants.$.vote']]);
    const before = (votes) => onDay(SUN, { round: 2, lastRound: 2, pastVotes: [{ date: SAT, round: 1, votes }] });
    const past = (userId, vote, override = null) => ({ userId, vote, voteReason: null, votedAt: 'then', override });

    it('is yes on a first day, and nobody else gets one', async () => {
        store.plan = onDay(null, { status: 'collecting', round: undefined });
        await set({ id: 'di', name: 'Di' });
        expect(written()).toEqual([['di', 'yes']]);
    });

    it.each([
        ['someone not on the guest list', { id: 'zed', name: 'Zed' }],
        ['someone who said the plan is not for them', { id: 'out', name: 'Out' }],
        ['a repeat setting its own day', null]
    ])('is not written for %s', async (_, by) => {
        const plan = onDay(SUN);
        store.plan = { ...plan, participants: [...plan.participants, { userId: 'out', in: false, vote: null, override: null }] };
        await set(by);
        expect(store.writes[0].update.$set.chosenDate).toBe(SAT);
        expect(store.bulk).toEqual([]);
    });

    it('is yes beside the answers put back for others on a day moved back to', async () => {
        store.plan = before([past('bo', 'no')]);
        await set({ id: 'ali', name: 'Ali' });
        expect(written().sort()).toEqual([['ali', 'yes'], ['bo', 'no']]);
    });

    it.each([
        ['a no of their own', past('ali', 'no')],
        ['a call made for them', past('ali', null, 'no')]
    ])('stays as it was on a day moved back to with %s', async (_, kept) => {
        store.plan = before([kept]);
        await set({ id: 'ali', name: 'Ali' });
        expect(written()).toEqual([['ali', kept.vote]]);
        expect(store.bulk[0].updateOne.update.$set['participants.$.override']).toBe(kept.override);
    });
});

describe('what a plan remembers', () => {
    it('keeps the time of day it was made with', async () => {
        await createPlan({ guildId: 'g1', name: 'Board games', participantIds: ['bo'], dateRange: { start: SAT, end: SUN }, timeOfDay: 'evening' });
        expect(store.writes[0].doc.timeOfDay).toBe('evening');
    });

    it('keeps whether everyone can see it, and nobody it was made with as having joined by themselves', async () => {
        const fields = { guildId: 'g1', name: 'Board games', participantIds: ['bo'], dateRange: { start: SAT, end: SUN } };
        await createPlan({ ...fields, isPublic: true });
        await createPlan({ ...fields, isPublic: false });
        expect(store.writes.map((w) => w.doc.isPublic)).toEqual([true, false]);
        expect(store.writes[0].doc.participants[0].picked).not.toBe(false);
    });

    it.each([['most people have', markMostInNotified], ['everyone has', markAllInNotified]])('does not tell whoever runs it that most have answered after saying %s', async (_, mark) => {
        await mark('p1');
        expect(store.writes[0].filter).toEqual({ planId: 'p1' });
        expect(store.writes[0].update.$set.mostInNotifiedAt).toBeInstanceOf(Date);
    });
});
