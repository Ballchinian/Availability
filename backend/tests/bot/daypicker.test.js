import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { eachDay, allowedDaysInRange, shiftDate, weekdayAllowed, weekdayOf } from '../../src/lib/dates.js';

const store = vi.hoisted(() => ({ plan: null, calendar: {}, answered: [], order: [] }));

vi.mock('../../src/db/plans/index.js', () => ({
    getPlan: vi.fn(async () => store.plan),
    getPlanByThread: vi.fn(async () => store.plan),
    getOpenPlansForUser: vi.fn(async () => [store.plan]),
    getCollectingPlansForUser: vi.fn(async () => [store.plan]),
    confirmParticipant: vi.fn(async (planId, userId) => {
        store.order.push(`yes from ${userId}`);
        const participants = store.plan.participants.map((p) => (p.userId === userId ? { ...p, in: true } : p));
        return (store.plan = { ...store.plan, participants });
    })
}));
vi.mock('../../src/db/availability.js', () => ({
    getAvailabilityInRange: vi.fn(async (_, start, end) => Object.keys(store.calendar).sort()
        .filter((date) => date >= start && date <= end)
        .map((date) => ({ date, hours: store.calendar[date] }))),
    replaceAvailabilityInRange: vi.fn(async (_, start, end, list, onlyDates) => {
        for (const date of Object.keys(store.calendar)) {
            if (date >= start && date <= end && (!onlyDates || onlyDates.includes(date))) delete store.calendar[date];
        }
        for (const { date, hours } of list) store.calendar[date] = hours;
        return list.length;
    })
}));
vi.mock('../../src/db/users.js', () => ({
    getPlanningPrefs: vi.fn(async (ids) => Object.fromEntries(ids.map((id) => [id, { coveredUntil: null, answered: store.answered, timeZone: 'Europe/London' }]))),
    addAnswered: vi.fn(async (_, window) => (store.answered = [...store.answered, window]))
}));
vi.mock('../../src/db/guilds.js', () => ({ getGuildConfig: vi.fn(async () => ({ setupComplete: true })) }));
vi.mock('../../src/bot/plans/index.js', async () => {
    const { ButtonBuilder, ButtonStyle } = await import('discord.js');
    const button = (label, id) => new ButtonBuilder().setLabel(label).setCustomId(id).setStyle(ButtonStyle.Secondary);
    return {
        answersMoved: vi.fn(async (userId, planIds) => store.order.push(`told about ${userId} in ${planIds}`)),
        setDayReply: vi.fn(() => ({ content: 'The day is set', components: [] })),
        cardFor: vi.fn(async (plan, participant) => ({ content: `Card for ${plan.name}, in: ${participant.in}`, components: [] })),
        datesButton: vi.fn((plan) => button('Tick my days', `free|open|${plan.planId}`)),
        answersButton: vi.fn((plan) => button("See everyone's answers", `answers|${plan.planId}`))
    };
});
vi.mock('../../src/bot/util.js', () => ({ planUrl: () => 'https://example.test/plan' }));

const { handleFreeComponent } = await import('../../src/bot/availability.js');

const ME = '123456789012345678';
const EPHEMERAL = 64;
const EVENING = [18, 19, 20, 21];
const WEEK_1 = eachDay('2026-06-08', '2026-06-14');
const WEEK_2 = eachDay('2026-06-15', '2026-06-21');
const THIRTEEN_WEEKS = ['2026-06-08', '2026-09-06'];

function setPlan(start, end, allowedWeekdays = null) {
    store.plan = {
        planId: 'ab12cd34ef', guildId: '987654321098765432', name: 'Board games', status: 'collecting', timeZone: 'Europe/London',
        dateRange: { start, end }, allowedWeekdays, chosenDate: null,
        participants: [{ userId: ME, in: null, sentBack: null }]
    };
}

const setClock = (date) => vi.setSystemTime(new Date(`${date}T12:00:00Z`));
const daysCounted = () => eachDay('2026-06-01', '2026-09-30')
    .filter((d) => store.answered.some((w) => d >= w.start && d <= w.end && weekdayAllowed(d, w.allowedWeekdays)));
const mondayOf = (date) => shiftDate(date, -((weekdayOf(date) + 6) % 7));

function expectDiscordAccepts(rows) {
    const controls = rows.flatMap((row) => row.components);
    const ids = controls.map((c) => c.custom_id).filter(Boolean);
    expect(rows.length).toBeLessThanOrEqual(5);
    for (const row of rows) expect(row.components.length).toBeLessThanOrEqual(5);
    for (const id of ids) expect(id.length).toBeLessThanOrEqual(100);
    expect(new Set(ids).size).toBe(ids.length);
}

function newMessage({ guild = false } = {}) {
    const ui = { content: null, controls: [], how: [], flags: 0 };
    const show = (how) => async (payload) => {
        const rows = (payload.components ?? []).map((row) => row.toJSON());
        expectDiscordAccepts(rows);
        ui.content = payload.content;
        ui.controls = rows.flatMap((row) => row.components);
        ui.flags = payload.flags;
        ui.how.push(how);
        store.order.push('press answered');
    };
    const send = (customId, values = []) => handleFreeComponent({
        customId, values, user: { id: ME }, inGuild: () => guild, message: { id: '555' }, update: show('update'), reply: show('reply'), deleteReply: async () => {}
    });
    ui.button = (label) => ui.controls.find((c) => c.label === label);
    ui.list = () => ui.controls.find((c) => c.options);
    ui.days = () => ui.list().options.map((o) => o.value);
    ui.ticked = () => ui.list().options.filter((o) => o.default).map((o) => o.value);
    ui.open = async () => {
        await send(`free|open|${store.plan.planId}`);
        return ui;
    };
    ui.press = (label) => {
        const button = ui.button(label);
        expect(button, `a "${label}" button`).toBeDefined();
        expect(button.disabled ?? false, `"${label}" disabled`).toBe(false);
        return send(button.custom_id);
    };
    ui.closeListWith = (values) => {
        const list = ui.list();
        expect(ui.days()).toEqual(expect.arrayContaining(values));
        expect(values.length).toBeGreaterThanOrEqual(list.min_values ?? 1);
        expect(values.length).toBeLessThanOrEqual(list.max_values ?? 1);
        return send(list.custom_id, values);
    };
    return ui;
}

const openList = (options) => newMessage(options).open();

async function everyPage() {
    const ui = await openList();
    const pages = [ui.days()];
    while (ui.button('Next') && !ui.button('Next').disabled) {
        await ui.press('Next');
        pages.push(ui.days());
    }
    return pages;
}

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    setClock('2026-06-01');
    Object.assign(store, { calendar: {}, answered: [], order: [] });
    setPlan(...THIRTEEN_WEEKS);
});
afterEach(() => vi.useRealTimers());

describe('where the list appears', () => {
    it.each([['a server', true, 'reply'], ['a DM', false, 'update']])('opens in %s and then stays in one message', async (_, guild, first) => {
        const ui = await openList({ guild });
        expect(Boolean(ui.flags & EPHEMERAL)).toBe(guild);

        await ui.press('Tick all');
        await ui.press('Next');
        await ui.closeListWith([WEEK_2[0]]);
        await ui.press('Back');
        await ui.press('Done');

        expect(ui.how).toEqual([first, 'update', 'update', 'update', 'update', 'update']);
    });
});

describe('pages', () => {
    it.each([
        ['a midweek start and end', '2026-06-10', '2026-06-23', [eachDay('2026-06-10', '2026-06-14'), WEEK_2, ['2026-06-22', '2026-06-23']]],
        ['a Sunday and the Monday after', '2026-06-14', '2026-06-15', [['2026-06-14'], ['2026-06-15']]]
    ])('break after Sunday for %s', async (_, start, end, pages) => {
        setPlan(start, end);
        expect(await everyPage()).toEqual(pages);
    });

    it.each([
        ['a year of every day', '2026-06-10', '2027-06-09', null],
        ['weekends', '2026-06-14', '2026-09-05', [0, 6]],
        ['Friday to Sunday', '2026-06-08', '2026-09-06', [0, 5, 6]]
    ])('ask each day once, in order, without splitting a week: %s', async (_, start, end, weekdays) => {
        setPlan(start, end, weekdays);

        const pages = await everyPage();

        expect(pages.flat()).toEqual(allowedDaysInRange(start, end, weekdays));
        expect(Math.max(...pages.map((p) => p.length))).toBeLessThanOrEqual(7);
        const weeks = pages.flatMap((p) => [...new Set(p.map(mondayOf))]);
        expect(new Set(weeks).size).toBe(weeks.length);
    });

    it('put 13 Saturdays on 2 pages, and count only those Saturdays as answered', async () => {
        setPlan('2026-06-13', '2026-09-05', [6]);
        const ui = await openList();
        const first = ui.days();
        expect(ui.content).toContain('Page 1 of 2');
        expect(ui.content).not.toMatch(/Week \d/);
        await ui.press('Next');
        expect(daysCounted()).toEqual(first);
        expect(first.length + ui.days().length).toBe(13);
    });
    it('leave out days that have passed', async () => {
        setPlan('2026-06-08', '2026-06-21');
        setClock('2026-06-10');
        const [first, second] = await everyPage();
        expect(first).not.toContain('2026-06-09');
        expect(first).toEqual(expect.arrayContaining(eachDay('2026-06-11', '2026-06-14')));
        expect(second).toEqual(WEEK_2);
    });

    it('stop Back on the first page and Next on the last', async () => {
        setPlan('2026-06-08', '2026-06-21');
        const ui = await openList();
        expect(ui.button('Back').disabled).toBe(true);
        await ui.press('Next');
        expect(ui.button('Next').disabled).toBe(true);
        await ui.press('Back');
        expect(ui.days()).toEqual(WEEK_1);
    });
});

describe('what the message says', () => {
    it('names the plan, the week and the ticks over the whole plan', async () => {
        store.calendar = { '2026-06-07': [], '2026-06-08': [], '2026-07-20': EVENING, '2026-09-06': [], '2026-09-07': [] };
        const ui = await openList();
        expect(ui.content).toContain('Board games');
        expect(ui.content).toContain('Which days are you free?');
        expect(ui.content).toContain('Week 1 of 13');
        expect(ui.content).toContain('3 days ticked so far');

        await ui.press('Next');
        expect(ui.content).toContain('Week 2 of 13');
        await ui.closeListWith(['2026-06-15']);
        expect(ui.content).toContain('4 days ticked so far');
        expect(ui.button('Set hours on the website').url).toBe('https://example.test/plan');
    });

    it('has nowhere to go on a one-day plan', async () => {
        setPlan('2026-06-10', '2026-06-10');
        const ui = await openList();
        expect(ui.button('Back')).toBeUndefined();
        expect(ui.button('Next')).toBeUndefined();
        expect(ui.content).not.toMatch(/(Week|Page) \d/);

        await ui.closeListWith(['2026-06-10']);
        expect(ui.content).toMatch(/\b1 day ticked so far/);
        expect(ui.button('Clear all')).toBeDefined();
    });
});

describe('ticking', () => {
    it('saves one page at a time and keeps the others', async () => {
        const ui = await openList();
        await ui.closeListWith(['2026-06-08', '2026-06-14']);
        expect(store.calendar).toEqual({ '2026-06-08': [], '2026-06-14': [] });

        await ui.press('Next');
        await ui.closeListWith(['2026-06-15']);
        await ui.closeListWith([]);
        expect(store.calendar).toEqual({ '2026-06-08': [], '2026-06-14': [] });

        await ui.press('Back');
        expect(ui.ticked()).toEqual(['2026-06-08', '2026-06-14']);
    });

    it('leaves days the plan does not ask about alone', async () => {
        setPlan('2026-06-13', '2026-09-05', [6]);
        store.calendar = { '2026-06-19': EVENING, '2026-06-20': [] };
        const ui = await openList();
        await ui.closeListWith([]);
        expect(store.calendar).toEqual({ '2026-06-19': EVENING });
    });

    it('still saves when midnight passes with the list open', async () => {
        const ui = await openList();
        setClock('2026-06-09');
        await ui.closeListWith(['2026-06-11']);
        expect(store.calendar).toHaveProperty('2026-06-11', []);
    });

    it('switches one button between Tick all and Clear all, for its page only', async () => {
        store.calendar = { '2026-06-15': [] };
        const ui = await openList();
        await ui.closeListWith(WEEK_1.slice(0, 6));
        expect(ui.button('Clear all')).toBeUndefined();

        await ui.press('Tick all');
        expect(Object.keys(store.calendar).sort()).toEqual([...WEEK_1, '2026-06-15']);
        expect(ui.button('Tick all')).toBeUndefined();

        await ui.press('Clear all');
        expect(store.calendar).toEqual({ '2026-06-15': [] });
        expect(ui.button('Tick all')).toBeDefined();
    });
});

describe('hours set on the website', () => {
    it('survive ticking and Clear all, which says which day it left, until unticked', async () => {
        store.calendar = { '2026-06-08': EVENING };
        const ui = await openList();
        await ui.closeListWith(['2026-06-08', '2026-06-09']);
        expect(store.calendar).toEqual({ '2026-06-08': EVENING, '2026-06-09': [] });

        await ui.press('Tick all');
        expect(store.calendar).toEqual({ ...Object.fromEntries(WEEK_1.map((d) => [d, []])), '2026-06-08': EVENING });

        await ui.press('Clear all');
        expect(store.calendar).toEqual({ '2026-06-08': EVENING });
        expect(ui.ticked()).toEqual(['2026-06-08']);
        expect(ui.content).toMatch(/\b8(th)? Jun|Jun\w* 8\b/);
        expect(ui.content).not.toMatch(/\b9(th)? Jun|Jun\w* 9\b/);

        await ui.closeListWith(['2026-06-09']);
        expect(store.calendar).toEqual({ '2026-06-09': [] });
    });
});

describe('Done', () => {
    it('is the first moment anyone is told, after the press is answered', async () => {
        const ui = await openList({ guild: true });
        await ui.press('Tick all');
        await ui.press('Next');
        await ui.closeListWith(['2026-06-15']);
        expect(new Set(store.order)).toEqual(new Set(['press answered']));

        store.order = [];
        await ui.press('Done');
        const told = store.order.findIndex((step) => step.startsWith(`told about ${ME} in`) && step.includes('ab12cd34ef'));
        expect(store.order).toContain(`yes from ${ME}`);
        expect(told).toBeGreaterThan(store.order.indexOf('press answered'));
    });

    it('turns a DM back into the card, with their yes on it', async () => {
        const ui = await openList();
        await ui.press('Done');
        expect(ui.content).toBe('Card for Board games, in: true');
    });

    it('counts only the page it was pressed on and says how much is left', async () => {
        const ui = await openList({ guild: true });
        await ui.press('Done');
        expect(daysCounted()).toEqual(WEEK_1);
        expect(ui.content).toMatch(/\b84 days\b/);
    });

    it('replies in a server with the days ticked over the whole plan, and what is left', async () => {
        setPlan('2026-06-08', '2026-06-28');
        store.calendar = { '2026-06-07': [], '2026-06-08': EVENING, '2026-06-29': [] };
        const ui = await openList({ guild: true });
        await ui.press('Next');
        await ui.closeListWith(['2026-06-15', '2026-06-16']);
        await ui.press('Done');
        expect(ui.content).toContain('3 days saved. You still have 7 days to fill in.');
        expect(ui.content).not.toMatch(/you're in/i);
    });

    it('says they are in when nothing is ticked, and what is left', async () => {
        setPlan('2026-06-08', '2026-06-21');
        const ui = await openList({ guild: true });
        await ui.press('Done');
        expect(ui.content).toContain("You're in. You still have 7 days to fill in.");
        expect(ui.content).not.toContain('saved');
    });

    it('says one day is left, then nothing once the last page is done', async () => {
        setPlan('2026-06-08', '2026-06-15');
        const ui = await openList({ guild: true });
        await ui.press('Done');
        expect(ui.content).toMatch(/\b1 day\b/);

        const again = await openList({ guild: true });
        await again.press('Done');
        expect(again.content).not.toMatch(/\bleft\b|\d+ days?\b/);
    });
});

describe('which pages count as answered', () => {
    it('counts a page left with Next, unticked, but not one left with Back', async () => {
        const ui = await openList();
        await ui.press('Next');
        await ui.closeListWith(['2026-06-15']);
        await ui.press('Back');
        expect(daysCounted()).toEqual(WEEK_1);
    });

    it.each([
        ['nothing', [], 1],
        ['the first week', [['2026-06-08', '2026-06-14']], 2],
        ['part of the second week', [['2026-06-08', '2026-06-17']], 2],
        ['weeks either side of a gap', [['2026-06-08', '2026-06-14'], ['2026-06-22', '2026-09-06']], 2],
        ['only the Saturdays', [[...THIRTEEN_WEEKS, [6]]], 1],
        ['everything', [THIRTEEN_WEEKS], 1]
    ])('reopens at the right week after answering %s', async (_, windows, week) => {
        store.answered = windows.map(([start, end, allowedWeekdays = null]) => ({ start, end, allowedWeekdays }));
        const ui = await openList();
        expect(ui.content).toContain(`Week ${week} of 13`);
    });
});

const PRESSES = [(ui) => ui.closeListWith(['2026-06-11']), (ui) => ui.press('Tick all'), (ui) => ui.press('Next'), (ui) => ui.press('Done')];
async function expectNothingSaved(change, press) {
    store.calendar = { '2026-06-08': EVENING };
    const ui = await openList();
    change();
    store.order = [];
    await press(ui);
    expect(store.calendar).toEqual({ '2026-06-08': EVENING });
    expect(store.answered).toEqual([]);
    expect(store.order).toEqual(['press answered']);
    return ui;
}

describe('a list the plan has moved on from', () => {
    it.each([
        ['a later start', () => setPlan('2026-06-10', '2026-09-06'), WEEK_1.slice(2)],
        ['a later end', () => setPlan('2026-06-08', '2026-09-13'), WEEK_1],
        ['fewer weekdays', () => setPlan(...THIRTEEN_WEEKS, [0, 1, 2, 4, 5, 6]), WEEK_1.filter((d) => d !== '2026-06-10')]
    ])('saves nothing once the plan has %s, and shows the new days', async (_, change, firstPage) => {
        for (const press of PRESSES) {
            setPlan(...THIRTEEN_WEEKS);
            const ui = await expectNothingSaved(change, press);
            expect(ui.content).toMatch(/saved nothing/i);
            expect(ui.days()).toEqual(firstPage);
        }
    });
    it('turns back into their card in a DM once the plan has a day', async () => {
        const ui = await openList();
        Object.assign(store.plan, { status: 'closed', chosenDate: '2026-06-12' });
        await ui.press('Next');
        expect(ui.content).toBe('Card for Board games, in: null');
    });
    it.each([
        ['called off', () => Object.assign(store.plan, { status: 'cancelled' })],
        ['given a day', () => Object.assign(store.plan, { status: 'closed', chosenDate: '2026-06-12' })],
        ['gone', () => (store.plan = null)],
        ['without them', () => (store.plan.participants = [])]
    ])('saves nothing when the plan is %s', async (_, change) => {
        for (const press of PRESSES) {
            setPlan(...THIRTEEN_WEEKS);
            await expectNothingSaved(change, press);
        }
    });
});
