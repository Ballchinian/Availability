import { describe, it, expect } from 'vitest';
import { allDms, button, card, cfg, contextOf, controls, dmsTo, every, finish, form, ID, ids, links, person, post, settle, soon, store, stored } from './interestWorld.js';
import { inThread, messages, sent } from './fakeDiscord.js';
import { rows } from '../db/fakeMongo.js';
import { handleInteraction } from '../../src/bot/interactions.js';
import { makeAPlan } from '../../src/api/makeAPlan.js';
import { planUrl } from '../../src/bot/util.js';

const FIND = `interest|find|${ID}`;

const press = async (customId, userId = 'ali') => {
    const click = button(customId, userId, `card-${userId}`);
    await finish(handleInteraction(click));
    return click;
};
const submission = (userId = 'ali', picked = { when: '28', timeOfDay: 'any' }) => form(`makeplan|${ID}`, userId, { on: `card-${userId}`, picked });
const send = (...args) => finish(handleInteraction(submission(...args)));

const joined = person('eve', { in: true, picked: false, cardMessageId: null });
const withEve = () => [person('ali', { in: true }), person('bo', { in: true }), person('cy'), joined];
const inTheThread = () => [...messages.values()].filter((m) => m.where === 't1');

describe('Make it a plan', () => {
    it('asks about a date on the same message, with a way on for either answer', async () => {
        store();
        await press(`interest|make|${ID}`);
        expect(card('ali').content).toContain('Do you have a date yet?');
        expect(ids(card('ali'))).toContain(FIND);
        expect(links(card('ali'))).toContain(`${planUrl(ID)}/edit?day`);
    });

    it('opens a form straight away that asks only how long and what time of day', async () => {
        store();
        const click = await press(FIND);
        expect(click.first).toBe('showModal');
        expect(click.modal.custom_id).toBe(`makeplan|${ID}`);

        const fields = Object.fromEntries(every(click.modal.components, (v) => 'custom_id' in v).map((f) => [f.custom_id, f.options]));
        const start = (options) => options.filter((o) => o.default).map((o) => o.value);
        expect(Object.keys(fields).sort()).toEqual(['timeOfDay', 'when']);
        expect(fields.when.map((o) => o.value)).toEqual(['14', '28', '90']);
        expect([start(fields.when), start(fields.timeOfDay)]).toEqual([['28'], ['any']]);
    });

    it('is only for whoever runs it, at every step', async () => {
        store();
        const before = stored();
        const steps = [await press(`interest|make|${ID}`, 'bo'), await press(FIND, 'bo')];
        await send('bo');

        expect(steps.map((click) => click.modal)).toEqual([null, null]);
        expect(ids(card('bo'))).not.toContain(FIND);
        expect(stored()).toEqual(before);
    });
});

describe('the plan it becomes', () => {
    //Midday in London is already the 21st in Kiritimati
    it("asks exactly who was interested, afresh, from tomorrow on the server's clock", async () => {
        cfg.timeZone = 'Pacific/Kiritimati';
        const before = store({ isPublic: true, timeZone: 'Pacific/Kiritimati', hostIds: ['ali', 'di'], participants: withEve() });
        await send('ali', { when: '14', timeOfDay: 'evening' });

        const plan = stored();
        const { planId, threadId, name, description, isPublic, hostIds } = before;
        expect(plan).toMatchObject({ planId, threadId, name, description, isPublic, hostIds });
        expect(plan).toMatchObject({ status: 'collecting', fromInterest: true, chosenDate: null, timeOfDay: 'evening' });
        expect(plan.dateRange).toEqual({ start: '2026-09-22', end: '2026-10-05' });
        expect(plan.participants.map((p) => [p.userId, p.in, p.picked ?? true]).sort()).toEqual([
            ['ali', null, true],
            ['bo', null, true],
            ['eve', null, true]
        ]);
    });

    it('asks each of them for their days in a new DM, and leaves the rest with a dead card', async () => {
        store({ participants: withEve() });
        await send();
        await soon(() => {
            expect(allDms().map((m) => m.where).sort()).toEqual(['dm ali', 'dm bo', 'dm eve']);
            expect(messages.get('card-cy').content).toMatch(/\bplan\b/i);
            expect(sent.filter((m) => m.where === 't1')).toHaveLength(1);
        });
        await settle();

        for (const userId of ['ali', 'bo', 'eve']) {
            expect(dmsTo(userId)).toHaveLength(1);
            expect(ids(card(userId))).toContain(`free|open|${ID}`);
        }
        expect(ids(messages.get('card-bo'))).toEqual([]);
        expect(ids(messages.get('card-cy'))).toEqual([]);
    });

    it('has one new post in the thread, which says anyone can join even on a private one', async () => {
        store();
        messages.get('post').components = [{ type: 1, components: [{ type: 2, label: "I'm interested", custom_id: `interest|yes|${ID}` }] }];
        await send();
        await soon(() => expect(stored().openerMessageId).not.toBe('post'));
        await settle();

        expect(sent.filter((m) => m.where === 't1')).toHaveLength(1);
        expect(post().content).toContain('Anyone can join by ticking their days.');
        expect(inTheThread().flatMap(ids)).toEqual([`free|open|${ID}`]);
    });

    it('takes exactly the people sent and the day sent, and asks them whether they can make it', async () => {
        const plan = store();
        const body = { name: 'Camping trip', announce: true, date: '2026-10-10', time: '19:00', participantIds: ['bo', 'eve'] };
        expect(await finish(makeAPlan(contextOf('ali'), plan, 'ali', body))).toEqual({ ok: true });

        expect(stored()).toMatchObject({ name: 'Camping trip', status: 'closed', chosenDate: '2026-10-10', chosenTime: '19:00' });
        expect(stored().participants.map((p) => p.userId).sort()).toEqual(['bo', 'eve']);
        await soon(() => {
            for (const userId of ['bo', 'eve']) expect(controls(dmsTo(userId)[0]).some((c) => c.custom_id?.startsWith(`vote|yes|${ID}`))).toBe(true);
            expect(inThread).toContain('eve');
        });
        await settle();
        expect(dmsTo('cy')).toEqual([]);
    });
});

describe('when it cannot become a plan', () => {
    it('stays as it was with nobody interested, and says so', async () => {
        store({ participants: [person('ali'), person('bo', { in: false })] });
        const before = stored();
        const sending = submission();
        await finish(handleInteraction(sending));

        expect(stored()).toEqual(before);
        expect(sending.said.join('')).toMatch(/\S/);
        await settle();
        expect(sent).toEqual([]);
    });

    it('is made once when it is sent twice at the same moment, and the second is told', async () => {
        store();
        const both = [submission('ali', { when: '14', timeOfDay: 'any' }), submission('ali', { when: '90', timeOfDay: 'any' })];
        await finish(Promise.all(both.map((sending) => handleInteraction(sending))));
        await soon(() => expect(dmsTo('bo')).toHaveLength(1));
        await settle();

        expect(both.filter((sending) => /already a plan/i.test(sending.said.join('\n')))).toHaveLength(1);
        expect(dmsTo('bo')).toHaveLength(1);
        expect(sent.filter((m) => m.where === 't1')).toHaveLength(1);
    });

    it('stays called off when that happened since it was read', async () => {
        const read = store();
        rows[0].status = 'cancelled';
        const before = stored();

        expect(await finish(makeAPlan(contextOf('ali'), read, 'ali', { start: '2026-09-21', end: '2026-10-18', timeOfDay: 'any' }))).toMatchObject({
            status: expect.any(Number),
            error: expect.stringMatching(/\S/)
        });
        expect(stored()).toEqual(before);
        await settle();
        expect(sent).toEqual([]);
    });
});
