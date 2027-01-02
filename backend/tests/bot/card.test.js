import { describe, it, expect } from 'vitest';
import { planCard } from '../../src/bot/plans/index.js';

const collecting = {
    planId: 'ab12cd34ef',
    guildId: 'g1',
    threadId: 't1',
    name: 'Camping',
    description: 'a weekend away',
    dateRange: { start: '2026-08-01', end: '2026-08-30' },
    status: 'collecting',
    chosenDate: null
};

const set = {
    ...collecting,
    status: 'closed',
    chosenDate: '2026-08-12',
    chosenTime: '19:00',
    chosenNote: 'meet at the station',
    timeZone: 'Europe/London',
    probeActive: false
};

const nobody = {};
const ids = (card) => card.components.flatMap((row) => row.components.filter((b) => b.data.custom_id).map((b) => b.data.custom_id));
const links = (card) => card.components.flatMap((row) => row.components.filter((b) => b.data.url).map((b) => [b.data.label, b.data.url]));

describe('planCard while a plan is still collecting', () => {
    const labels = (card) => card.components.flatMap((row) => row.components.map((b) => b.data.label));
    const ANSWERS = "See everyone's answers";
    const covered = { state: 'covered', line: "Your calendar already answers this: you're free on 3 of the 5 days." };
    const partial = { state: 'partial', line: 'Your calendar answers up to Tue 4 Aug, so there are 3 days after that to fill in.' };
    const none = { state: 'none', line: 'Then fill in your dates.' };

    it('says who invited them to what, and asks for their days', () => {
        const card = planCard(collecting, nobody, { guildName: 'The server', actorName: 'Ali', ask: none });
        expect(card.content).toBe(
            'Ali invited you to **Camping** in The server.\nFinding a day, Sat 1 Aug to Sun 30 Aug\na weekend away\n\nWhich days are you free?'
        );
    });

    it('opens the tick list, and links to the answers', () => {
        const card = planCard(collecting, nobody, { ask: none });
        expect(ids(card)[0]).toBe('free|open|ab12cd34ef');
        expect(links(card)).toEqual([
            [ANSWERS, expect.stringMatching(/#\/plan\/ab12cd34ef\/overview$/)]
        ]);
    });

    it.each([
        ['nothing filled in', {}, none, ['Tick my days', 'Not for me', ANSWERS], 'Which days are you free?'],
        ['some days filled in', {}, partial, ['Tick my days', 'Not for me', ANSWERS], partial.line],
        ['a calendar that answers it all', {}, covered, ["I'm in", 'Not for me', ANSWERS], covered.line],
        ['no days left to ask about', {}, { state: 'covered', line: '' }, ["I'm in", 'Not for me', ANSWERS], 'Are you in?'],
        ['a yes and nothing left to do', { in: true }, { state: 'covered', line: '' }, ['Tick my days', 'Not for me', ANSWERS], "You're in."],
        ['a yes and days to fill in', { in: true }, { state: 'none', line: 'Now fill in your dates.' }, ['Tick my days', 'Not for me', ANSWERS], "You're in. Now fill in your dates."],
        ['a no', { in: false }, covered, ["I'm in", ANSWERS], "You said it's not for you."],
        ['a calendar that could not be read', {}, undefined, ['Tick my days', 'Not for me', ANSWERS], 'Which days are you free?']
    ])('has one main button first and one ask, with %s', (_, p, ask, buttons, line) => {
        const card = planCard(collecting, p, { ask });
        expect(labels(card)).toEqual(buttons);
        expect(card.content.split('\n\n').at(-1)).toBe(line);
    });

    it.each([
        ['days saved and none left to fill in', { in: true }, { state: 'covered', line: '', saved: 9 }, '9 days saved.'],
        ['one day saved and more to fill in', { in: true }, { ...partial, saved: 1 }, `1 day saved. ${partial.line}`],
        ['a yes from before the question', { confirmed: true }, { state: 'covered', line: '', saved: 2 }, '2 days saved.'],
        ['no days saved and more to fill in', { in: true }, { ...partial, saved: 0 }, `You're in. ${partial.line}`],
        ['answers that do not count yet', { in: true }, { state: 'none', line: 'Now fill in your dates.', saved: 3 }, "You're in. Now fill in your dates."],
        ['days saved and no word on being in', {}, { ...covered, saved: 9 }, covered.line],
        ['days saved and a no', { in: false }, { ...covered, saved: 9 }, "You said it's not for you."]
    ])('counts the days saved only for someone in whose answers count, with %s', (_, p, ask, line) => {
        expect(planCard(collecting, p, { ask }).content.split('\n\n').at(-1)).toBe(line);
    });

    it.each([
        ['evening', 'Finding a day, Sat 1 Aug to Sun 30 Aug, in the evening'],
        ['daytime', 'Finding a day, Sat 1 Aug to Sun 30 Aug, in the daytime'],
        ['any', 'Finding a day, Sat 1 Aug to Sun 30 Aug']
    ])('says the time of day it is looking for when there is one: %s', (timeOfDay, line) => {
        const { content } = planCard({ ...collecting, timeOfDay }, nobody, {});
        expect(content.split('\n').filter((l) => l.startsWith('Finding a day'))).toEqual([line]);
    });

    it('answers with the same presses as cards already sent', () => {
        expect(ids(planCard(collecting, nobody, { ask: covered }))).toEqual(['join|yes|ab12cd34ef', 'join|no|ab12cd34ef']);
    });

    it('reads someone who filled in before the question as in', () => {
        expect(planCard(collecting, { confirmed: true }, {}).content).toContain("You're in.");
    });

    it('says a repeat came round rather than naming whoever the sweep ran as', () => {
        const { content } = planCard({ ...collecting, repeatedFrom: 'zz99' }, nobody, { actorName: 'Ali' });
        expect(content).toContain('Back round again, finding a day, Sat 1 Aug to Sun 30 Aug');
        expect(content).not.toContain('Ali');
    });

    it('takes the actor off the participant when none is passed', () => {
        const { content } = planCard(collecting, { cardActor: 'Ali' }, { guildName: 'The server' });
        expect(content).toContain('Ali invited you to **Camping** in The server.');
    });

    it('still reads properly with no actor anywhere', () => {
        const { content } = planCard(collecting, nobody, { guildName: 'The server' });
        expect(content).toContain("You're on the plan **Camping** in The server.");
    });
});

describe('planCard once a day is set', () => {
    it('states the day, the time and the note, with no calendar links', () => {
        const { content, components } = planCard(set, nobody, { guildName: 'The server', actorName: 'Ali' });
        expect(content).toMatch(/^\*\*DAY SET\*\*/);
        expect(content).toContain('Ali set the plan "Camping" in The server for');
        expect(content).toContain('Wed 12 Aug 2026');
        expect(content).toContain('7pm');
        expect(content).toContain('meet at the station');
        expect(content).toContain('a weekend away');
        expect(content).not.toMatch(/calendar\.google|\.ics/);
        expect(ids({ components })).toEqual([]);
    });

    it('says moved rather than set when the day was already taken', () => {
        const { content } = planCard(set, nobody, { actorName: 'Ali', moved: true });
        expect(content).toMatch(/^\*\*CHANGED\*\*/);
        expect(content).toContain('Ali moved the plan "Camping"');
    });

    it('takes the moved flag off the participant when none is passed', () => {
        const { content } = planCard(set, { cardActor: 'Ali', cardMoved: true }, {});
        expect(content).toContain('Ali moved the plan "Camping"');
    });

    it('carries the yes/no buttons while the confirmation is running', () => {
        const card = planCard({ ...set, probeActive: true }, nobody, { actorName: 'Ali' });
        expect(card.content).toMatch(/^\*\*DAY SET\*\*/);
        expect(card.content).toMatch(/Can you make it\?$/);
        expect(ids(card)).toEqual(['vote|yes|ab12cd34ef|r0', 'vote|no|ab12cd34ef|r0']);
    });
});

describe('planCard for somebody who has already answered', () => {
    it('keeps a yes on the card, with a way to change it and no calendar links', () => {
        const card = planCard({ ...set, probeActive: true }, { vote: 'yes' }, { actorName: 'Ali' });
        expect(card.content).toContain("You're down as coming.");
        expect(card.content).not.toContain('Can you make it?');
        expect(card.content).not.toMatch(/calendar\.google|\.ics/);
        expect(ids(card)).toEqual(['vote|yes|ab12cd34ef|r0', 'vote|no|ab12cd34ef|r0']);
    });

    it('keeps a no on the card', () => {
        const card = planCard({ ...set, probeActive: true }, { vote: 'no' }, { actorName: 'Ali' });
        expect(card.content).toContain("You're down as not coming.");
    });

    it('drops the buttons and the answer once the confirmation is closed', () => {
        const card = planCard({ ...set, probeActive: false }, { vote: 'yes' }, { actorName: 'Ali' });
        expect(ids(card)).toEqual([]);
        expect(card.content).not.toContain("You're down as coming.");
        expect(card.content).toContain('Ali set the plan "Camping"');
    });
});

describe('planCard asides', () => {
    it('puts an aside after the plan and before the call to action', () => {
        const { content } = planCard({ ...set, probeActive: true }, nobody, { actorName: 'Ali', aside: 'Worth a proper look.' });
        expect(content.indexOf('Worth a proper look.')).toBeLessThan(content.indexOf('Can you make it?'));
        expect(content.indexOf('meet at the station')).toBeLessThan(content.indexOf('Worth a proper look.'));
    });

    it('puts it under the plan on a card still collecting dates', () => {
        const { content } = planCard(collecting, nobody, { actorName: 'Ali', aside: 'Ali has asked you to fill in your dates.' });
        expect(content.indexOf('a weekend away')).toBeLessThan(content.indexOf('Ali has asked you'));
    });

    it('swaps the banner for this send and no rebuild after it', () => {
        expect(planCard(collecting, nobody, { title: 'REMINDER' }).content).toMatch(/^\*\*REMINDER\*\*/);
        expect(planCard(collecting, nobody, {}).content).not.toMatch(/^\*\*[A-Z ]+\*\*/);
    });
});

describe('planCard wording', () => {
    const cards = () => [
        planCard(collecting, nobody, { actorName: 'Ali' }),
        planCard({ ...set, probeActive: true }, nobody, { actorName: 'Ali' }),
        planCard({ ...set, probeActive: true }, { vote: 'yes' }, {}),
        planCard({ ...set, status: 'cancelled' }, nobody, { actorName: 'Ali' })
    ];

    it('puts a banner only on news, not on an invitation', () => {
        expect(cards().map((c) => c.content.match(/^\*\*([A-Z ]+)\*\*/)?.[1])).toEqual([undefined, 'DAY SET', 'DAY SET', 'CALLED OFF']);
    });
});
