import { describe, it, expect } from 'vitest';
import { answerLists, opener } from '../../src/bot/plans/opener.js';
import { shiftDate, today, weekdayOf } from '../../src/lib/dates.js';

const day = (n) => shiftDate(today(), n);

const finding = (participants = [], over = {}) => ({
    planId: 'ab12cd34ef',
    guildId: 'g1',
    name: 'Camping',
    description: 'a weekend away',
    dateRange: { start: day(1), end: day(10) },
    allowedWeekdays: null,
    status: 'collecting',
    chosenDate: null,
    chosenTime: null,
    chosenNote: null,
    probeActive: false,
    timeZone: 'Europe/London',
    round: 3,
    participants,
    ...over
});

const daySet = (participants = [], over = {}) =>
    finding(participants, { status: 'closed', chosenDate: day(5), chosenTime: '19:00', probeActive: true, ...over });

const person = (userId, over = {}) => ({ userId, in: null, vote: null, override: null, invited: true, confirmed: false, ...over });

const filled = { coveredUntil: day(10), answered: [], timeZone: 'Europe/London' };
const answering = (...answered) => ({ coveredUntil: null, answered, timeZone: 'Europe/London' });

const NAMES = { ann: 'Ann', bo: 'Bo', cy: 'Cy', di: 'Di' };
const titles = (lists) => lists.map((l) => l.title);
const titleFor = (plan, prefs = {}) => titles(answerLists(plan, prefs, NAMES));

const contentOf = (plan, prefs = {}, names = NAMES) => opener(plan, answerLists(plan, prefs, names)).content;

function shownLists(content) {
    return [...content.matchAll(/\*\*([^*\n]+) \((\d+)\):\*\*([^\n]*)/g)].map(([, title, count, rest]) => {
        const more = rest.match(/(?:^|,|\s)\s*and (\d+) more$/);
        const line = more ? rest.slice(0, more.index) : rest;
        return {
            title,
            count: Number(count),
            names: line.split(',').map((n) => n.trim()).filter(Boolean),
            more: more ? Number(more[1]) : 0
        };
    });
}

const buttons = (payload) =>
    payload.components.flatMap((row) => (row.toJSON ? row.toJSON() : row).components.map((b) => (b.toJSON ? b.toJSON() : b)));

describe('the lists while finding a day', () => {
    it('are answered, still to answer and cannot make it, in that order', () => {
        const plan = finding([person('ann', { in: false }), person('bo'), person('cy', { in: true })]);

        expect(answerLists(plan, { cy: filled }, NAMES)).toEqual([
            { title: 'Answered', count: 1, names: ['Cy'] },
            { title: 'Still to answer', count: 1, names: ['Bo'] },
            { title: "Can't make it", count: 1, names: ['Ann'] }
        ]);
    });

    it('keep someone who is in but has filled no dates as still to answer', () => {
        expect(titleFor(finding([person('ann', { in: true })]))).toEqual(['Still to answer']);
    });

    it('keep someone whose dates are filled but who has not said they are in as still to answer', () => {
        expect(titleFor(finding([person('ann')]), { ann: filled })).toEqual(['Still to answer']);
    });

    it('count someone as answered only once the very last day is filled', () => {
        const plan = finding([person('ann', { in: true })]);

        expect(titleFor(plan, { ann: { ...filled, coveredUntil: day(9) } })).toEqual(['Still to answer']);
        expect(titleFor(plan, { ann: { ...filled, coveredUntil: day(10) } })).toEqual(['Answered']);
    });

    it('notice a single unanswered day in the middle', () => {
        const plan = finding([person('ann', { in: true })]);
        const before = { start: day(1), end: day(4), allowedWeekdays: null };

        expect(titleFor(plan, { ann: answering(before, { start: day(6), end: day(10), allowedWeekdays: null }) })).toEqual(['Still to answer']);
        expect(titleFor(plan, { ann: answering(before, { start: day(5), end: day(10), allowedWeekdays: null }) })).toEqual(['Answered']);
    });

    it('do not ask for days that have already gone', () => {
        const plan = finding([person('ann', { in: true })], { dateRange: { start: day(-5), end: day(3) } });

        expect(titleFor(plan, { ann: answering({ start: day(-1), end: day(3), allowedWeekdays: null }) })).toEqual(['Answered']);
    });

    it('ask only for the weekdays the plan asks about', () => {
        const plan = finding([person('ann', { in: true })], {
            dateRange: { start: day(1), end: day(14) },
            allowedWeekdays: [weekdayOf(day(3))]
        });
        const first = { start: day(3), end: day(3), allowedWeekdays: null };
        const second = { start: day(10), end: day(10), allowedWeekdays: null };

        expect(titleFor(plan, { ann: answering(first, second) })).toEqual(['Answered']);
        expect(titleFor(plan, { ann: answering(first) })).toEqual(['Still to answer']);
    });

    it('put someone who said no under cannot make it even when their dates are filled', () => {
        expect(titleFor(finding([person('ann', { in: false })]), { ann: filled })).toEqual(["Can't make it"]);
    });
});

describe('the lists once a day is set', () => {
    it('are coming, cannot make it and still to answer, in that order', () => {
        const plan = daySet([person('ann', { in: true }), person('bo', { vote: 'no' }), person('cy', { vote: 'yes' })]);

        expect(answerLists(plan, {}, NAMES)).toEqual([
            { title: 'Coming', count: 1, names: ['Cy'] },
            { title: "Can't make it", count: 1, names: ['Bo'] },
            { title: 'Still to answer', count: 1, names: ['Ann'] }
        ]);
    });

    it('do not take filled dates as a yes to the day', () => {
        expect(titleFor(daySet([person('ann', { in: true })]), { ann: filled })).toEqual(['Still to answer']);
    });

    it.each([
        ['yes', 'no', "Can't make it"],
        ['no', 'yes', 'Coming'],
        [null, 'yes', 'Coming'],
        [null, 'no', "Can't make it"]
    ])('let the organiser beat a vote of %s with %s', (vote, override, title) => {
        expect(titleFor(daySet([person('ann', { in: true, vote, override })]))).toEqual([title]);
    });

    it('put someone who said the plan is not for them under cannot make it, unless an answer to the day says otherwise', () => {
        expect(titleFor(daySet([person('ann', { in: false })]))).toEqual(["Can't make it"]);
        expect(titleFor(daySet([person('ann', { in: false, vote: 'yes' })]))).toEqual(['Coming']);
        expect(titleFor(daySet([person('ann', { in: false, override: 'yes' })]))).toEqual(['Coming']);
    });

    it('leave out people who are not invited to the day, whatever they answered', () => {
        const out = { invited: false };
        const plan = daySet([
            person('ann', { vote: 'yes' }),
            person('bo', { ...out, vote: 'yes' }),
            person('cy', { ...out, in: false }),
            person('di', out)
        ]);

        expect(answerLists(plan, {}, NAMES)).toEqual([{ title: 'Coming', count: 1, names: ['Ann'] }]);
    });
});

describe('any list', () => {
    it('is not returned when nobody is in it', () => {
        expect(answerLists(finding(), {}, NAMES)).toEqual([]);
        expect(answerLists(daySet(), {}, NAMES)).toEqual([]);
    });

    it('counts people whose name is unknown but names only the known', () => {
        const plan = daySet([person('ann', { vote: 'yes' }), person('ghost', { vote: 'yes' }), person('phantom', { vote: 'no' })]);

        expect(answerLists(plan, {}, NAMES)).toEqual([
            { title: 'Coming', count: 2, names: ['Ann'] },
            { title: "Can't make it", count: 1, names: [] }
        ]);
    });
});

describe('names in the post', () => {
    it('follow the title and count, separated by commas, with nothing left over when all are shown', () => {
        const content = contentOf(daySet([person('ann', { vote: 'yes' }), person('bo', { vote: 'yes' }), person('cy')]));

        expect(content).toMatch(/\*\*Coming \(2\):\*\* Ann, Bo\s*$/m);
        expect(content).toMatch(/\*\*Still to answer \(1\):\*\* Cy\s*$/m);
        expect(content).not.toMatch(/and \d+ more/);
    });

    it('end with how many more there are when some are unknown', () => {
        const people = ['ann', 'ghost', 'bo', 'phantom'].map((id) => person(id, { vote: 'yes' }));

        expect(shownLists(contentOf(daySet(people)))).toEqual([{ title: 'Coming', count: 4, names: ['Ann', 'Bo'], more: 2 }]);
    });

    it('give way to the whole count when nobody is known', () => {
        const content = contentOf(finding([person('ghost'), person('phantom')]));

        expect(shownLists(content)).toEqual([{ title: 'Still to answer', count: 2, names: [], more: 2 }]);
    });

    it('never ping anyone', () => {
        const names = { ann: '@everyone', bo: '<@111111111111111111>' };
        for (const make of [finding, daySet]) {
            const plan = make([person('ann'), person('bo')]);
            const { allowedMentions } = opener(plan, answerLists(plan, {}, names));

            expect([allowedMentions.parse, allowedMentions.users ?? [], allowedMentions.roles ?? []]).toEqual([[], [], []]);
        }
    });

    it.each(['*star*', '**bold**', '__x__', '_x_', '~~gone~~', '`code`', '||hidden||', '[tap](https://a.example)', '<@111111111111111111>'])(
        'show %s literally',
        (name) => {
            const content = contentOf(daySet([person('ann', { vote: 'yes' })]), {}, { ann: name });
            const line = content.split('**Coming (1):**')[1].split('\n')[0].trim();
            const literal = line.replace(/\u200b/g, '').replace(/\\([^a-zA-Z0-9\s])/g, '$1');
            const stillFormatting = line.replace(/\\[^a-zA-Z0-9\s]/g, '');

            expect(literal).toBe(name);
            expect(stillFormatting).not.toMatch(/([*_`]|~~|\|\|).*\1|\[[^\]]*\]\(|<@\d/);
        }
    );
});

describe('a crowded post', () => {
    const LIMIT = 2000;
    const long = { name: 'N'.repeat(90), description: 'd'.repeat(280) };
    const crowd = Array.from({ length: 200 }, (_, i) => `u${i}`);
    const plainNames = Object.fromEntries(crowd.map((id) => [id, id.padEnd(32, 'x')]));
    const starNames = Object.fromEntries(crowd.map((id) => [id, '*'.repeat(32)]));

    const spread = (answers) => crowd.map((id, i) => person(id, answers[i % answers.length]));
    const lopsided = (answers) => crowd.map((id, i) => person(id, answers[Math.max(0, i - 197)]));

    const lookingAnswers = [{ in: true }, { in: null }, { in: false }];
    const dayAnswers = [{ vote: 'yes' }, { vote: 'no' }, { vote: null }];
    const allFilled = Object.fromEntries(crowd.map((id) => [id, filled]));

    const crowds = [
        ['finding a day, spread over the lists', finding(spread(lookingAnswers), long)],
        ['finding a day, nearly all in the first list', finding(lopsided(lookingAnswers), long)],
        ['on a set day, spread over the lists', daySet(spread(dayAnswers), long)],
        ['on a set day, nearly all in the first list', daySet(lopsided(dayAnswers), long)]
    ];

    it.each(crowds)('stays within the limit with every list and an honest count, %s', (_, plan) => {
        const lists = answerLists(plan, allFilled, plainNames);
        const { content } = opener(plan, lists);
        const shown = shownLists(content);

        expect(content.length).toBeLessThanOrEqual(LIMIT);
        expect(shown.map(({ title, count }) => ({ title, count }))).toEqual(lists.map(({ title, count }) => ({ title, count })));
        expect(shown).toHaveLength(3);
        for (const list of shown) {
            expect(list.names.length + list.more).toBe(list.count);
            expect(Object.values(plainNames)).toEqual(expect.arrayContaining(list.names));
        }
    });

    it.each(crowds)('stays within the limit when every character of a name needs escaping, %s', (_, plan) => {
        const { content } = opener(plan, answerLists(plan, allFilled, starNames));

        expect(content.length).toBeLessThanOrEqual(LIMIT);
        expect(content.match(/\(\d+\):\*\*/g)).toHaveLength(3);
    });
});

describe('what the post keeps back', () => {
    it('never gives the reasons people had for saying no', () => {
        const no = { in: false, vote: 'no', inReason: 'hospital visit', voteReason: 'broke this month' };
        for (const make of [finding, daySet]) {
            const plan = make([person('ann', no)]);
            const lists = answerLists(plan, {}, NAMES);

            expect(JSON.stringify([lists, opener(plan, lists)])).not.toMatch(/hospital visit|broke this month/);
        }
    });

    it('shows no lists and no buttons once the plan is called off', () => {
        const lists = [{ title: 'Coming', count: 1, names: ['Zebedee'] }];
        const payload = opener(daySet([person('ann', { vote: 'yes' })], { status: 'cancelled' }), lists);

        expect(shownLists(payload.content)).toEqual([]);
        expect(payload.content).not.toContain('Zebedee');
        expect(payload.components).toEqual([]);
    });
});

describe('the buttons', () => {
    const links = (payload) => buttons(payload).filter((b) => b.url?.endsWith('/plan/ab12cd34ef/overview'));
    const votes = (payload) => buttons(payload).map((b) => b.custom_id).filter((id) => id?.startsWith('vote|'));

    it('link to the overview while finding a day, with nothing to vote on and even without lists', () => {
        const payload = opener(finding());

        expect(links(payload)).toHaveLength(1);
        expect(votes(payload)).toEqual([]);
        expect(shownLists(payload.content)).toEqual([]);
    });

    it('link to the overview and take a yes or a no for this round while the yes/no is open', () => {
        const payload = opener(daySet());

        expect(links(payload)).toHaveLength(1);
        expect(votes(payload)).toEqual(['vote|yes|ab12cd34ef|r3', 'vote|no|ab12cd34ef|r3']);
    });
});
