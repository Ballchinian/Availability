import { describe, it, expect, beforeEach, vi } from 'vitest';

const store = vi.hoisted(() => ({ doc: null }));

vi.mock('../../src/db/mongo.js', () => ({
    collections: { plans: 'plans' },
    col: () => ({
        findOne: async ({ planId }) => (store.doc?.planId === planId ? structuredClone(store.doc) : null),
        updateOne: async (filter, update) => {
            const nin = filter['participants.userId']?.$nin || [];
            if (store.doc.participants.some((p) => nin.includes(p.userId))) return { modifiedCount: 0 };
            store.doc.participants.push(...(update.$push?.participants.$each ?? []));
            Object.assign(store.doc, update.$set);
            for (const key of Object.keys(update.$unset || {})) delete store.doc[key];
            return { modifiedCount: 1 };
        }
    })
}));

const { addParticipants } = await import('../../src/db/plans/index.js');

const ids = () => store.doc.participants.map((p) => p.userId);

beforeEach(() => {
    store.doc = { planId: 'p1', participants: [{ userId: 'ali' }] };
});

describe('addParticipants', () => {
    it('adds the same id once however many times it is sent', async () => {
        await addParticipants('p1', ['bo', 'bo', 'cass']);
        expect(ids()).toEqual(['ali', 'bo', 'cass']);
    });

    it('leaves anyone already on the plan where they are', async () => {
        await addParticipants('p1', ['ali', 'bo']);
        expect(ids()).toEqual(['ali', 'bo']);
    });

    it('marks only people who joined by themselves as not picked', async () => {
        await addParticipants('p1', ['bo']);
        await addParticipants('p1', ['cass'], { id: 'cass', name: 'Cass' }, { picked: false });
        const [, bo, cass] = store.doc.participants;
        expect(bo.picked).not.toBe(false);
        expect(cass.picked).toBe(false);
    });

    it('lets whoever runs it hear again that everyone is in only when they added someone', async () => {
        const told = { allInNotifiedAt: 'then', mostInNotifiedAt: 'then', probeAllYesNotifiedAt: 'then' };
        Object.assign(store.doc, told);
        await addParticipants('p1', ['cass'], { id: 'cass', name: 'Cass' }, { picked: false });
        expect(store.doc).toMatchObject(told);

        await addParticipants('p1', ['bo'], { id: 'ali', name: 'Ali' });
        expect(store.doc.allInNotifiedAt ?? null).toBe(null);
    });

    it('puts each person on once when two adds land together', async () => {
        await Promise.all([addParticipants('p1', ['bo', 'cass']), addParticipants('p1', ['cass', 'dee'])]);
        expect(ids().sort()).toEqual(['ali', 'bo', 'cass', 'dee']);
    });
});
