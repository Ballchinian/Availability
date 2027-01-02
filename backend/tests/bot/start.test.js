import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Collection, MessageFlags, MessageFlagsBitField, PermissionFlagsBits as P, PermissionsBitField } from 'discord.js';

const world = vi.hoisted(() => ({ ctx: null, log: [] }));

vi.mock('../../src/bot/client.js', () => ({ client: {} }));
vi.mock('../../src/db/guilds.js', async (real) => ({
    ...(await real()),
    getGuildConfig: vi.fn(async () => {
        world.log.push('getGuildConfig');
        return world.ctx.cfg;
    })
}));
vi.mock('../../src/api/context.js', () => ({
    guildContext: vi.fn(async () => {
        world.log.push('guildContext');
        return world.ctx;
    })
}));
vi.mock('../../src/api/startPlan.js', () => ({ startPlan: vi.fn() }));

const { attachEvents } = await import('../../src/bot/events.js');
const { canPlan } = await import('../../src/bot/permissions.js');
const { createUrl, planUrl } = await import('../../src/bot/util.js');
const { startPlan } = await import('../../src/api/startPlan.js');
const { guildContext } = await import('../../src/api/context.js');

const ROLE = 'r1';
const memberWith = ({ permission = P.SendMessages, roles = [] } = {}) => ({
    id: 'bo',
    displayName: 'Bo',
    user: { id: 'bo', bot: false },
    permissions: new PermissionsBitField(permission),
    roles: { cache: new Collection(roles.map((id) => [id, { id }])) }
});

const PLANNER = { roles: [ROLE] };
const ADMIN = { permission: P.ManageGuild };
const NEITHER = { roles: ['other'] };

let member;

function become(who, timeZone = 'Europe/London') {
    member = memberWith(who);
    const canManage = member.permissions.has(P.ManageGuild);
    const cfg = { guildId: 'g1', guildName: 'The server', setupComplete: true, plannerRoleId: ROLE, timeZone };
    const guild = { id: 'g1', name: 'The server', members: { cache: new Collection([['bo', member]]), fetch: async () => member } };
    world.ctx = { guild, cfg, member, isMember: true, isPlanner: canManage || member.roles.cache.has(ROLE), canManage };
}

function interaction(customId, over = {}) {
    return {
        customId,
        guildId: 'g1',
        channelId: 'info',
        user: { id: 'bo' },
        member,
        memberPermissions: member.permissions,
        guild: world.ctx.guild ?? { id: 'g1', members: { fetch: async () => member } },
        inGuild: () => true,
        isAutocomplete: () => false,
        isChatInputCommand: () => false,
        isModalSubmit: () => false,
        isMessageComponent: () => false,
        isButton: () => false,
        isStringSelectMenu: () => false,
        isAnySelectMenu: () => false,
        isRepliable: () => true,
        reply: vi.fn(async () => {}),
        update: vi.fn(async () => {}),
        showModal: vi.fn(async () => {}),
        deferUpdate: vi.fn(async () => {
            world.log.push('deferUpdate');
        }),
        editReply: vi.fn(async () => {}),
        deleteReply: vi.fn(async () => {}),
        followUp: vi.fn(async () => {}),
        ...over
    };
}

const button = (customId) => interaction(customId, { isMessageComponent: () => true, isButton: () => true });

const choose = (value) =>
    interaction('start|see', { values: [value], isMessageComponent: () => true, isStringSelectMenu: () => true, isAnySelectMenu: () => true });

function submission({ id = 'startform|public', name = 'Board games', about = '', who = ['bo', 'sam'], when = '28', timeOfDay = 'any' } = {}) {
    const text = { name, about };
    const picked = { when, timeOfDay };
    return interaction(id, {
        isModalSubmit: () => true,
        isFromMessage: () => true,
        fields: {
            getTextInputValue: (id) => text[id],
            getSelectedUsers: (id) => (id === 'who' ? new Collection(who.map((u) => [u, { id: u }])) : null),
            getRadioGroup: (id) => picked[id] ?? null
        }
    });
}

async function send(event) {
    const listeners = {};
    attachEvents({ once: () => {}, on: (name, fn) => (listeners[name] = fn) });
    await listeners.interactionCreate(event);
    return event;
}

//Discord.js accepts builders and plain camelCase objects alike
function asSent(value) {
    const snake = (v) => {
        if (Array.isArray(v)) return v.map(snake);
        if (v === null || typeof v !== 'object') return v;
        return Object.fromEntries(Object.entries(v).map(([k, x]) => [k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`), snake(x)]));
    };
    return snake(JSON.parse(JSON.stringify(value)));
}

function every(value, wanted) {
    if (value === null || typeof value !== 'object') return [];
    const inside = Object.values(value).flatMap((v) => every(v, wanted));
    return wanted(value) ? [value, ...inside] : inside;
}

const controlsIn = (payload) => every(asSent(payload), (v) => 'custom_id' in v || 'url' in v);
const buttonsIn = (payload) => controlsIn(payload).filter((v) => !v.options);
const seeOptions = (payload) => controlsIn(payload).find((v) => v.custom_id === 'start|see').options;
const pickedIn = (payload) => seeOptions(payload).filter((o) => o.default).map((o) => o.value);
const idsIn = (payload) => buttonsIn(payload).flatMap((b) => b.custom_id ?? []);
const linksIn = (payload) => buttonsIn(payload).flatMap((b) => b.url ?? []);
const only = (fn) => {
    expect(fn).toHaveBeenCalledTimes(1);
    return fn.mock.calls[0][0];
};

function expectRefusal(payload) {
    expect(payload.content).toContain(`<@&${ROLE}>`);
    expect(payload.content).toMatch(/admin/i);
    expect(controlsIn(payload)).toEqual([]);
    expect(payload.allowedMentions).toMatchObject({ parse: [] });
    expect(payload.allowedMentions.roles ?? []).toEqual([]);
}

beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-09-20T12:00:00Z') });
    become(PLANNER);
    startPlan.mockImplementation(async () => {
        world.log.push('startPlan');
        return { planId: 'abcdef', dropped: 0 };
    });
    world.log.length = 0;
});

afterEach(() => vi.useRealTimers());

describe('who may start a plan', () => {
    it.each([
        ['an admin without the role', ADMIN, ROLE, true],
        ['an Administrator without the role', { permission: P.Administrator }, ROLE, true],
        ['an admin where no role is set', ADMIN, null, true],
        ['someone with the role who is not an admin', PLANNER, ROLE, true],
        ['someone with only another role', NEITHER, ROLE, false],
        ['someone who can manage roles but not the server', { permission: P.ManageRoles }, ROLE, false],
        ['someone with nothing where no role is set', {}, null, false]
    ])('%s', (_, who, plannerRoleId, allowed) => {
        expect(Boolean(canPlan(memberWith(who), { plannerRoleId }))).toBe(allowed);
    });
});

describe('pressing Start a plan', () => {
    it.each([['a planner', PLANNER], ['an admin without the role', ADMIN]])(
        'privately asks %s about a date, with a way on for either answer',
        async (_, who) => {
            become(who);
            const payload = only((await send(button('start|open'))).reply);

            expect(new MessageFlagsBitField(payload.flags).has(MessageFlags.Ephemeral)).toBe(true);
            const buttons = buttonsIn(payload);
            expect(buttons.map((b) => b.custom_id ?? b.url)).toEqual(['start|find|public', `${createUrl('g1')}?day`, 'start|interest|public', createUrl('g1')]);
            expect(buttons.slice(2).map((b) => b.label)).toEqual(["Just see who's interested", 'Use the website']);
        }
    );

    it('asks who can see the plan, with everyone already picked', async () => {
        const payload = only((await send(button('start|open'))).reply);
        expect(seeOptions(payload).map((o) => [o.value, o.label])).toEqual([
            ['public', 'Everyone here can see it'],
            ['private', 'Only people I pick can see it']
        ]);
        expect(pickedIn(payload)).toEqual(['public']);
    });

    it('privately tells anyone else which role they need, pinging nobody', async () => {
        become(NEITHER);
        const payload = only((await send(button('start|open'))).reply);

        expect(new MessageFlagsBitField(payload.flags).has(MessageFlags.Ephemeral)).toBe(true);
        expectRefusal(payload);
    });

    it('removes what the last press put up', async () => {
        const first = await send(button('start|open'));
        const second = await send(button('start|open'));

        await vi.waitFor(() => expect(first.deleteReply).toHaveBeenCalledTimes(1));
        expect(second.reply).toHaveBeenCalledTimes(1);
        expect(second.deleteReply).not.toHaveBeenCalled();
    });
});

describe('changing who can see it', () => {
    it.each([
        ['private', ['?day&private', '?private']],
        ['public', ['?day', '']]
    ])('to %s shows that picked in the same reply, and carries it on every button', async (choice, queries) => {
        const changed = await send(choose(choice));
        const edits = [...changed.update.mock.calls, ...changed.editReply.mock.calls];

        expect(edits).toHaveLength(1);
        expect(changed.reply).not.toHaveBeenCalled();
        expect(changed.followUp).not.toHaveBeenCalled();
        const [payload] = edits[0];
        expect(pickedIn(payload)).toEqual([choice]);
        expect(idsIn(payload)).toEqual([`start|find|${choice}`, `start|interest|${choice}`]);
        expect(linksIn(payload)).toEqual(queries.map((q) => `${createUrl('g1')}${q}`));
    });
});

describe('the form', () => {
    const open = async (id = 'start|find|public') => {
        const pressed = await send(button(id));
        return { pressed, modal: asSent(only(pressed.showModal)) };
    };
    const field = (modal, id) => every(modal, (v) => v.custom_id === id)[0];

    it('is the first answer to the press, as Discord refuses a form after any other', async () => {
        const { pressed } = await open();
        for (const other of ['reply', 'update', 'deferUpdate']) expect(pressed[other]).not.toHaveBeenCalled();
    });

    it.each([
        ['start|find|public', 'startform|public', 'Who should I notify?'],
        ['start|find|private', 'startform|private', "Who's coming?"],
        ['start|find', 'startform|private', "Who's coming?"]
    ])('opened from %s comes back as %s and asks %s', async (pressed, id, question) => {
        const { modal } = await open(pressed);
        expect(modal.custom_id).toBe(id);
        expect(every(modal, (v) => v.component?.custom_id === 'who')[0].label).toBe(question);
    });

    it('is one Discord accepts', async () => {
        const { modal } = await open();
        expect(modal.components.length).toBeLessThanOrEqual(5);
        expect(modal.title.length).toBeLessThanOrEqual(45);
        const labels = every(modal, (v) => typeof v.label === 'string').map((v) => v.label);
        for (const label of labels) expect(label.length).toBeLessThanOrEqual(45);
    });

    it('needs a name and lets the description be left out', async () => {
        const { modal } = await open();
        expect(field(modal, 'name').required).not.toBe(false);
        expect(field(modal, 'name').max_length).toBe(90);
        expect(field(modal, 'about')).toMatchObject({ required: false, max_length: 280 });
    });

    it.each(['public', 'private'])('starts with whoever pressed picked, and takes 1 to 25 people, when %s', async (choice) => {
        const who = field((await open(`start|find|${choice}`)).modal, 'who');
        expect(who.default_values).toEqual([{ id: 'bo', type: 'user' }]);
        expect(who.min_values ?? 1).toBe(1);
        expect(who.max_values).toBe(25);
    });

    it('offers three lengths of time with 28 days already picked', async () => {
        const { options } = field((await open()).modal, 'when');
        expect(options.map((o) => o.value)).toEqual(['14', '28', '90']);
        expect(options.filter((o) => o.default).map((o) => o.value)).toEqual(['28']);
    });

    it('offers each time of day with any already picked', async () => {
        const { options } = field((await open()).modal, 'timeOfDay');
        expect(options.map((o) => o.value).sort()).toEqual(['any', 'daytime', 'evening']);
        expect(options.filter((o) => o.default).map((o) => o.value)).toEqual(['any']);
    });

    it('leaves the link to the website to the question before it', async () => {
        expect(JSON.stringify((await open()).modal)).not.toContain(createUrl('g1'));
    });
});

describe('sending the form', () => {
    const body = () => startPlan.mock.calls[0][2];

    it('starts the plan that was filled in, for whoever sent it', async () => {
        await send(submission({ name: 'Cinema', about: 'The late one', who: ['bo', 'sam', 'jo'] }));

        expect(guildContext).toHaveBeenCalledWith('g1', 'bo');
        expect(startPlan).toHaveBeenCalledTimes(1);
        const [ctx, userId] = startPlan.mock.calls[0];
        expect(ctx).toBe(world.ctx);
        expect(userId).toBe('bo');
        expect(body()).toMatchObject({ name: 'Cinema', description: 'The late one', participantIds: ['bo', 'sam', 'jo'] });
    });

    it.each([
        ['startform|public', true],
        ['startform|private', false],
        ['startform', false]
    ])('from %s starts a plan everyone can see: %s', async (id, isPublic) => {
        await send(submission({ id }));
        expect(body().isPublic).toBe(isPublic);
    });

    it('does not put someone back on the list who took themself off it', async () => {
        await send(submission({ who: ['sam'] }));
        expect(body().participantIds).toEqual(['sam']);
    });

    it.each([
        ['14', 'Pacific/Kiritimati', '2026-09-20T12:00:00Z', '2026-09-22', '2026-10-05'],
        ['28', 'Pacific/Kiritimati', '2026-09-20T12:00:00Z', '2026-09-22', '2026-10-19'],
        ['90', 'Pacific/Kiritimati', '2026-09-20T12:00:00Z', '2026-09-22', '2026-12-20'],
        ['14', 'America/Los_Angeles', '2026-09-20T03:00:00Z', '2026-09-20', '2026-10-03']
    ])("runs from tomorrow to %s days after today on the server's clock in %s", async (when, zone, now, start, end) => {
        vi.setSystemTime(new Date(now));
        become(PLANNER, zone);
        await send(submission({ when }));
        expect(body()).toMatchObject({ start, end });
    });

    it('passes on the time of day that was picked', async () => {
        await send(submission({ timeOfDay: 'evening' }));
        expect(body().timeOfDay).toBe('evening');
    });

    it('tells Discord it arrived before doing anything slow', async () => {
        await send(submission());
        expect(world.log[0]).toBe('deferUpdate');
        expect(world.log).toContain('startPlan');
    });

    it('swaps the question for a link to change the plan', async () => {
        const payload = only((await send(submission())).editReply);
        expect(linksIn(payload)).toContain(`${planUrl('abcdef')}/edit`);
        expect(controlsIn(payload).filter((c) => c.custom_id)).toEqual([]);
        expect(payload.content).not.toMatch(/\b0\b/);
    });

    it.each([
        ['says to pick a day on a public plan with nobody else picked', 'startform|public', ['bo'], true],
        ['leaves that out once someone else is picked too', 'startform|public', ['bo', 'sam'], false],
        ['leaves that out when the one person picked is someone else', 'startform|public', ['sam'], false],
        ['leaves that out on a private plan', 'startform|private', ['bo'], false]
    ])('%s', async (_, id, who, says) => {
        const { content } = only((await send(submission({ id, who }))).editReply);
        expect(content.includes("Pick a day whenever you're ready.")).toBe(says);
    });

    it('says how many of the people picked were left out', async () => {
        startPlan.mockResolvedValue({ planId: 'abcdef', dropped: 13 });
        expect(only((await send(submission())).editReply).content).toMatch(/\b13\b/);
    });

    it.each([
        ['startform|public', 'public'],
        ['startform|private', 'private'],
        ['startform', 'private']
    ])('shows why a plan from %s was turned down and lets them try again with %s still picked', async (id, choice) => {
        startPlan.mockResolvedValue({ status: 429, error: 'Too many plans today.' });
        const payload = only((await send(submission({ id }))).editReply);
        expect(payload.content).toContain('Too many plans today.');
        expect(pickedIn(payload)).toEqual([choice]);
        expect(idsIn(payload)).toEqual([`start|find|${choice}`, `start|interest|${choice}`]);
        expect(linksIn(payload).filter((url) => url.endsWith('/edit'))).toEqual([]);
    });

    it('starts nothing for someone who lost the role since opening it, and takes the buttons away', async () => {
        become(NEITHER);
        const payload = only((await send(submission())).editReply);

        expect(startPlan).not.toHaveBeenCalled();
        expectRefusal(payload);
        //Discord keeps the old buttons when an edit leaves components out
        expect(payload.components).toEqual([]);
        expect(payload.content).toBe(only((await send(button('start|open'))).reply).content);
    });

    it('starts nothing, and still answers, when the server cannot be read', async () => {
        world.ctx = { error: 404, message: 'The bot is not in that server.' };
        const sent = await send(submission());
        expect(startPlan).not.toHaveBeenCalled();
        expect(sent.editReply).toHaveBeenCalled();
    });
});
