import { describe, it, expect } from 'vitest';
import { allDms, button, card, crowd, finish, ID, ids, onPlan, person, post, settle, soon, store, stored } from './interestWorld.js';
import { messages } from './fakeDiscord.js';
import { handleInteraction } from '../../src/bot/interactions.js';
import { notifyHostsDropped } from '../../src/bot/plans/index.js';
import { MAX_PARTICIPANTS } from '../../src/lib/limits.js';

const YES = `interest|yes|${ID}`;
const NO = `interest|no|${ID}`;

const press = async (customId, userId, on = 'post') => {
    const click = button(customId, userId, on);
    await finish(handleInteraction(click));
    return click;
};
const inDm = (customId, userId) => press(customId, userId, `card-${userId}`);

describe("pressing I'm interested in the thread", () => {
    it('is answered privately with a way back out, and moves the counts without a DM to anyone', async () => {
        store();
        const click = await press(YES, 'cy');

        expect(onPlan('cy').in).toBe(true);
        const [reply] = click.replies;
        expect(reply.isPrivate).toBe(true);
        expect(ids(reply)).toContain(NO);

        await soon(() => {
            expect(post().content).toMatch(/\*\*Interested \(3\):\*\*.*\bCy\b/);
            expect(card('ali').content).toMatch(/\b3\b[\s\S]*\bCy\b|\bCy\b[\s\S]*\b3\b/);
        });
        await settle();
        expect(ids(post())).toEqual([YES]);
        expect(allDms()).toEqual([]);
    });

    it.each([['public', true], ['private', false]])('adds someone not on a %s one, as not picked', async (_, isPublic) => {
        store({ isPublic });
        await press(YES, 'eve');
        expect(onPlan('eve')).toMatchObject({ in: true, picked: false });

        await settle();
        expect(allDms()).toEqual([]);
    });

    it('changes nothing the second time', async () => {
        store();
        await press(YES, 'eve');
        const before = stored().participants;
        const again = await press(YES, 'eve');

        expect(stored().participants).toEqual(before);
        expect(ids(again.replies[0])).toContain(NO);
    });

    it('says a full one is full, and still takes a yes from someone already asked', async () => {
        store({ isPublic: true, participants: crowd(MAX_PARTICIPANTS).map((id) => person(id, { cardMessageId: null })) });
        const click = await press(YES, 'eve');
        expect(click.said.join('\n')).toMatch(/\bfull\b/i);
        expect(stored().participants).toHaveLength(MAX_PARTICIPANTS);

        await press(YES, 'u0');
        expect(onPlan('u0').in).toBe(true);
    });
});

describe('answering in a DM', () => {
    it('turns the card round each way, as often as they like, and tells nobody', async () => {
        store();
        await inDm(YES, 'cy');
        expect(onPlan('cy').in).toBe(true);
        expect(ids(card('cy'))).toEqual([NO]);

        await inDm(NO, 'cy');
        expect(onPlan('cy').in).not.toBe(true);
        expect(ids(card('cy'))).toEqual([YES]);
        await soon(() => expect(post().content).toMatch(/\*\*Interested \(2\):\*\*/));
        expect(post().content).not.toMatch(/\bCy\b/);

        await inDm(YES, 'cy');
        expect(onPlan('cy').in).toBe(true);
        await settle();
        expect(allDms()).toEqual([]);
    });

    it('does not put someone back on who is no longer on it', async () => {
        store();
        messages.set('card-eve', { id: 'card-eve', where: 'dm eve', content: '', components: [] });
        const click = await inDm(YES, 'eve');

        expect(onPlan('eve')).toBeUndefined();
        expect(click.said.join('')).toMatch(/\S/);
    });
});

describe('someone leaving the thread', () => {
    it('is told to nobody', async () => {
        await notifyHostsDropped(store(), 'bo', null);
        expect(allDms()).toEqual([]);
    });
});

describe('Take me off in the private reply', () => {
    it('stops them being interested, and tells nobody', async () => {
        store();
        const click = await press(NO, 'bo', 'private-reply');
        expect(onPlan('bo')?.in).not.toBe(true);
        expect(click.first).toBe('update');

        await soon(() => expect(post().content).toMatch(/\*\*Interested \(1\):\*\* Ali\s*$/m));
        await settle();
        expect(allDms()).toEqual([]);
    });
});

describe('a press once it is over', () => {
    it.each([
        ['became a plan', { status: 'collecting', fromInterest: true, dateRange: { start: '2026-09-21', end: '2026-10-18' } }],
        ['was called off', { status: 'cancelled' }]
    ])('says so and changes nothing when it %s', async (_, over) => {
        store(over);
        const before = stored().participants;
        const clicks = [await press(YES, 'eve'), await press(YES, 'cy'), await press(NO, 'bo'), await inDm(YES, 'cy'), await inDm(NO, 'bo')];

        expect(stored().participants).toEqual(before);
        for (const click of clicks) expect(click.said.join('')).toMatch(/\S/);
    });
});
