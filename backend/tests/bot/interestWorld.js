import { beforeEach, afterEach, vi } from 'vitest';
import { Collection, MessageFlags, MessageFlagsBitField } from 'discord.js';
import { rows } from '../db/fakeMongo.js';
import { clearDiscord, edit, guild, memberOf, messages, names, PLANNER_ROLE, planners, put, sent } from './fakeDiscord.js';

vi.mock('../../src/db/mongo.js', async (real) => ({ ...(await real()), ...(await import('../db/fakeMongo.js')).mongo }));
vi.mock('../../src/bot/client.js', async () => ({ client: (await import('./fakeDiscord.js')).client }));
vi.mock('../../src/db/guilds.js', async (real) => ({ ...(await real()), getGuildConfig: vi.fn(async () => cfg) }));
vi.mock('../../src/api/context.js', () => ({ guildContext: vi.fn(async (guildId, userId) => contextOf(userId)) }));
vi.mock('../../src/db/ratelimits.js', () => ({ takeAction: vi.fn(async () => ({ allowed: true })), refundAction: vi.fn(async () => {}) }));
vi.mock('../../src/db/users.js', async (real) => ({ ...(await real()), getPlanningPrefs: vi.fn(async () => ({})) }));
vi.mock('../../src/db/availability.js', async (real) => ({
    ...(await real()),
    getAvailabilityInRange: vi.fn(async () => []),
    getAvailabilityForUsersInRange: vi.fn(async () => []),
    getLastUpdated: vi.fn(async () => ({}))
}));

export const ID = 'ab12cd34ef';
export const cfg = { guildId: 'g1', guildName: 'The server', setupComplete: true, plansChannelId: 'c1', plannerRoleId: PLANNER_ROLE, timeZone: 'Europe/London' };
export const contextOf = (userId) => ({ guild, cfg, member: memberOf(userId), isMember: true, isPlanner: planners.has(userId), canManage: false });

export const person = (userId, over = {}) => ({
    userId,
    in: null,
    vote: null,
    override: null,
    invited: true,
    confirmed: false,
    cardMessageId: `card-${userId}`,
    cardActor: 'Ali',
    ...over
});

//Ali runs it and is on it, Bo is interested, Cy has not said, and Eve is in the server but not on it
export function store(over = {}) {
    const plan = {
        planId: ID,
        guildId: 'g1',
        threadId: 't1',
        threadParentId: 'c1',
        openerMessageId: 'post',
        name: 'Camping',
        description: 'A weekend away',
        status: 'interest',
        dateRange: null,
        allowedWeekdays: null,
        chosenDate: null,
        chosenTime: null,
        chosenNote: null,
        probeActive: false,
        repeatWeeks: null,
        isPublic: false,
        timeZone: 'Europe/London',
        createdBy: 'ali',
        hostIds: ['ali'],
        createdAt: new Date('2026-09-01T12:00:00Z'),
        history: [{ type: 'created', at: new Date('2026-09-01T12:00:00Z'), by: 'ali', byName: 'Ali' }],
        participants: [person('ali', { in: true }), person('bo', { in: true }), person('cy')],
        ...over
    };
    rows.push(plan);
    put('post', 't1');
    for (const p of plan.participants) if (p.cardMessageId) put(p.cardMessageId, `dm ${p.userId}`);
    return structuredClone(plan);
}

export const stored = () => structuredClone(rows[0]);
export const onPlan = (userId) => stored().participants.find((p) => p.userId === userId);
export const post = () => messages.get(stored().openerMessageId);
export const card = (userId) => messages.get(onPlan(userId).cardMessageId);
export const allDms = () => sent.filter((m) => m.where.startsWith('dm '));
export const dmsTo = (userId) => sent.filter((m) => m.where === `dm ${userId}`);

//Discord.js accepts builders and plain camelCase objects alike
function asSent(value) {
    const snake = (v) => {
        if (Array.isArray(v)) return v.map(snake);
        if (v === null || typeof v !== 'object') return v;
        return Object.fromEntries(Object.entries(v).map(([k, x]) => [k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`), snake(x)]));
    };
    return snake(JSON.parse(JSON.stringify(value)));
}

export function every(value, wanted) {
    if (value === null || typeof value !== 'object') return [];
    const inside = Object.values(value).flatMap((v) => every(v, wanted));
    return wanted(value) ? [value, ...inside] : inside;
}

export const controls = (payload) => every(asSent(payload?.components ?? []), (v) => 'custom_id' in v || 'url' in v);
export const ids = (payload) => controls(payload).flatMap((c) => c.custom_id ?? []);
export const links = (payload) => controls(payload).flatMap((c) => c.url ?? []);

function interaction(customId, userId, on, over) {
    const inGuild = !messages.get(on)?.where.startsWith('dm ');
    const click = { first: null, said: [], replies: [], modal: null };
    let replied = null;

    const note = (how, payload) => {
        click.first ??= how;
        const body = typeof payload === 'string' ? { content: payload } : (payload ?? {});
        if (body.content) click.said.push(body.content);
        return body;
    };
    const keep = (body) => {
        const shown = { isPrivate: new MessageFlagsBitField(body.flags ?? 0).has(MessageFlags.Ephemeral), ...body };
        click.replies.push(shown);
        return shown;
    };
    const onMessage = (body) => {
        if (messages.has(on)) edit(on, body);
    };

    return Object.assign(click, {
        customId,
        guildId: inGuild ? 'g1' : null,
        channelId: inGuild ? 't1' : `dm ${userId}`,
        message: { id: on ?? 'somewhere' },
        guild: inGuild ? guild : null,
        user: { id: userId, username: userId, bot: false },
        member: inGuild ? memberOf(userId) : null,
        memberPermissions: inGuild ? memberOf(userId).permissions : null,
        inGuild: () => inGuild,
        isAutocomplete: () => false,
        isChatInputCommand: () => false,
        isModalSubmit: () => false,
        isMessageComponent: () => false,
        isButton: () => false,
        isStringSelectMenu: () => false,
        isAnySelectMenu: () => false,
        isRepliable: () => true,
        reply: async (payload) => void (replied = keep(note('reply', payload))),
        deferReply: async (payload) => void (replied = keep(note('deferReply', payload))),
        followUp: async (payload) => void keep(note('followUp', payload)),
        update: async (payload) => onMessage(note('update', payload)),
        deferUpdate: async () => void note('deferUpdate'),
        editReply: async (payload) => {
            const body = note('editReply', payload);
            if (replied) Object.assign(replied, body);
            else onMessage(body);
        },
        deleteReply: async () => {},
        showModal: async (modal) => {
            note('showModal');
            click.modal = asSent(modal);
        },
        ...over
    });
}

export const button = (customId, userId, on) => interaction(customId, userId, on, { isMessageComponent: () => true, isButton: () => true });

export const form = (customId, userId, { on, text = {}, people = [], picked = {} } = {}) =>
    interaction(customId, userId, on, {
        isModalSubmit: () => true,
        isFromMessage: () => true,
        fields: {
            getTextInputValue: (id) => text[id],
            getSelectedUsers: () => new Collection(people.map((id) => [id, { id }])),
            getRadioGroup: (id) => picked[id] ?? null
        }
    });

export async function finish(work) {
    let over = false;
    const done = Promise.resolve(work).finally(() => (over = true));
    done.catch(() => {});
    for (let i = 0; i < 100 && !over; i++) await vi.advanceTimersByTimeAsync(1000);
    return done;
}

export const settle = () => vi.advanceTimersByTimeAsync(60000);

export const soon = (check) =>
    vi.waitFor(async () => {
        await vi.advanceTimersByTimeAsync(5000);
        await check();
    });

export function crowd(count) {
    const people = Array.from({ length: count }, (_, i) => `u${i}`);
    for (const id of people) names[id] = '*'.repeat(32);
    return people;
}

beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-09-20T12:00:00Z') });
    rows.length = 0;
    clearDiscord();
    cfg.timeZone = 'Europe/London';
});

afterEach(async () => {
    await settle();
    vi.useRealTimers();
});
