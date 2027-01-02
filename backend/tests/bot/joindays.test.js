import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const store = vi.hoisted(() => ({ plan: null, calendar: {}, full: false }));

vi.mock('../../src/db/plans/index.js', () => ({
    getPlan: vi.fn(async () => store.plan),
    getPlanByThread: vi.fn(async () => store.plan),
    getOpenPlansForUser: vi.fn(async () => []),
    getCollectingPlansForUser: vi.fn(async () => []),
    confirmParticipant: vi.fn(async (planId, userId) => {
        const participants = store.plan.participants.map((p) => (p.userId === userId ? { ...p, in: true } : p));
        return (store.plan = { ...store.plan, participants });
    })
}));
vi.mock('../../src/db/availability.js', () => ({
    getAvailabilityInRange: vi.fn(async () => Object.keys(store.calendar).sort().map((date) => ({ date, hours: store.calendar[date] }))),
    replaceAvailabilityInRange: vi.fn(async (userId, start, end, list) => {
        for (const { date, hours } of list) store.calendar[date] = hours;
        return list.length;
    })
}));
vi.mock('../../src/db/users.js', () => ({ getPlanningPrefs: vi.fn(async () => ({})), addAnswered: vi.fn(async () => []) }));
vi.mock('../../src/db/guilds.js', () => ({ getGuildConfig: vi.fn(async () => ({ setupComplete: true })) }));
vi.mock('../../src/bot/plans/index.js', async () => {
    const { ButtonBuilder, ButtonStyle } = await import('discord.js');
    const button = (label, id) => new ButtonBuilder().setLabel(label).setCustomId(id).setStyle(ButtonStyle.Secondary);
    return {
        answersMoved: vi.fn(async () => {}),
        setDayReply: vi.fn(() => ({ content: 'The day is set', components: [] })),
        cardFor: vi.fn(async () => ({ content: 'Their card', components: [] })),
        datesButton: vi.fn((plan) => button('Tick my days', `free|open|${plan.planId}`)),
        answersButton: vi.fn((plan) => button("See everyone's answers", `answers|${plan.planId}`)),
        joinPlan: vi.fn(async (plan, userId) => {
            if (store.full) return null;
            return (store.plan = { ...store.plan, participants: [...store.plan.participants, { userId, in: null, picked: false }] });
        })
    };
});
vi.mock('../../src/bot/util.js', () => ({ planUrl: () => 'https://example.test/plan' }));

const { handleFreeComponent } = await import('../../src/bot/availability.js');
const { confirmParticipant } = await import('../../src/db/plans/index.js');
const { joinPlan } = await import('../../src/bot/plans/index.js');

const ME = '123456789012345678';
const picked = { userId: 'bo', in: null };

function newMessage({ guild = true } = {}) {
    const ui = { content: '', controls: [] };
    const show = async (payload) => {
        ui.content = payload.content;
        ui.controls = (payload.components ?? []).flatMap((row) => row.toJSON().components);
    };
    const send = (customId, values = []) =>
        handleFreeComponent({
            customId,
            values,
            user: { id: ME, username: 'cy' },
            member: { id: ME, displayName: 'Cy' },
            inGuild: () => guild,
            message: { id: '555' },
            update: show,
            reply: show,
            editReply: show,
            followUp: show,
            deleteReply: async () => {}
        });
    ui.list = () => ui.controls.find((c) => c.options);
    ui.open = async () => {
        await send(`free|open|${store.plan.planId}`);
        return ui;
    };
    ui.press = (label) => send(ui.controls.find((c) => c.label === label).custom_id);
    ui.tick = (...days) => send(ui.list().custom_id, days);
    return ui;
}

beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-06-01T12:00:00Z') });
    Object.assign(store, {
        calendar: {},
        full: false,
        plan: {
            planId: 'ab12cd34ef', guildId: 'g1', name: 'Board games', status: 'collecting', timeZone: 'Europe/London', isPublic: true,
            dateRange: { start: '2026-06-08', end: '2026-06-21' }, allowedWeekdays: null, chosenDate: null, participants: [picked]
        }
    });
});
afterEach(() => vi.useRealTimers());

describe('someone not on a public plan pressing Tick my days in its thread', () => {
    it('goes on the plan only when they press Done', async () => {
        const ui = await newMessage().open();
        await ui.tick('2026-06-08');
        await ui.press('Next');
        await ui.press('Tick all');
        await ui.press('Back');
        expect(store.plan.participants).toEqual([picked]);

        await ui.press('Done');
        expect(store.plan.participants).toEqual([picked, { userId: ME, in: true, picked: false }]);
    });

    it("goes on a private one too when it began as seeing who's interested", async () => {
        Object.assign(store.plan, { isPublic: false, fromInterest: true });
        const ui = await newMessage().open();
        await ui.press('Done');
        expect(store.plan.participants).toEqual([picked, { userId: ME, in: true, picked: false }]);
    });

    it('is told it is full, and is not added, when there is no room', async () => {
        const ui = await newMessage().open();
        store.full = true;
        await ui.press('Done');
        expect(ui.content).toMatch(/\bfull\b/i);
        expect(confirmParticipant).not.toHaveBeenCalled();
    });

    it.each([
        ['got its day', { status: 'closed', chosenDate: '2026-06-12' }],
        ['was called off', { status: 'cancelled' }]
    ])('is not added by Done on a plan that %s since', async (_, change) => {
        const ui = await newMessage().open();
        Object.assign(store.plan, change);
        await ui.press('Done');
        expect(joinPlan).not.toHaveBeenCalled();
    });
});

describe('someone not on a plan who gets no list', () => {
    it.each([
        ['on a private plan', false, true],
        ['on a plan from before plans could be public', undefined, true],
        ['in a DM about a public plan', true, false]
    ])('is %s', async (_, isPublic, guild) => {
        store.plan.isPublic = isPublic;
        const ui = await newMessage({ guild }).open();
        expect(ui.content).toMatch(/\S/);
        expect(ui.list()).toBeUndefined();
    });
});
