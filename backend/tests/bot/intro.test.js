import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ChannelType, MessageFlags, MessageFlagsBitField } from 'discord.js';

const store = vi.hoisted(() => ({ cfg: null }));
const db = vi.hoisted(() => ({
    getGuildConfig: vi.fn(async () => store.cfg && { ...store.cfg }),
    saveGuildConfig: vi.fn(async (...args) => Object.assign(store.cfg, args.find((arg) => arg && typeof arg === 'object')))
}));
vi.mock('../../src/bot/client.js', () => ({ client: {} }));
vi.mock('../../src/db/guilds.js', async (real) => ({ ...(await real()), ...db }));
vi.mock('../../src/api/context.js', () => ({ guildContext: vi.fn() }));
vi.mock('../../src/api/startPlan.js', () => ({ startPlan: vi.fn() }));

const { onThreadCreate } = await import('../../src/bot/intro.js');
const { attachEvents } = await import('../../src/bot/events.js');

let screen;
let sent;
let failures;
let savedWhenDeleted;
const pin = vi.fn(async () => {});

const post = (id) => {
    const message = {
        id,
        pin,
        delete: async () => {
            if (!screen.delete(id)) throw new Error('Unknown Message');
            savedWhenDeleted = store.cfg.introMessageId;
        }
    };
    screen.set(id, message);
    return message;
};

const channel = {
    id: 'plans',
    send: async (payload) => {
        await Promise.resolve();
        if (failures-- > 0) throw new Error('Missing Permissions');
        sent.push(payload);
        return post(`new${sent.length}`);
    },
    messages: {
        fetch: async (id) => {
            if (!screen.has(id)) throw new Error('Unknown Message');
            return screen.get(id);
        }
    }
};

const thread = (over = {}) => ({ id: 't1', guildId: 'g1', parentId: 'plans', parent: channel, type: ChannelType.PublicThread, ...over });
const onScreen = () => [...screen.keys()];

beforeEach(() => {
    vi.clearAllMocks();
    screen = new Map();
    sent = [];
    failures = 0;
    savedWhenDeleted = null;
    post('old');
    store.cfg = {
        guildId: 'g1',
        guildName: 'The server',
        setupComplete: true,
        plannerRoleId: 'r1',
        timeZone: 'Europe/London',
        plansChannelId: 'plans',
        infoChannelId: 'plans',
        introMessageId: 'old'
    };
});

describe('a public thread in the plans channel', () => {
    it.each([['a person', true], ['the bot', false]])('made by %s moves the start message to the bottom, pinging and pinning nothing', async (_, newlyCreated) => {
        const listeners = {};
        attachEvents({ once: () => {}, on: (name, fn) => (listeners[name] = fn) });
        listeners.threadCreate(thread(), newlyCreated);

        await vi.waitFor(() => expect(onScreen()).toEqual(['new1']));
        expect(JSON.stringify(sent[0])).toContain('start|open');
        expect(new MessageFlagsBitField(sent[0].flags).has(MessageFlags.SuppressNotifications)).toBe(true);
        expect(savedWhenDeleted).toBe('new1');
        expect(pin).not.toHaveBeenCalled();
    });

    it('brings the start message back when the old one was deleted by hand', async () => {
        screen.clear();
        await onThreadCreate(thread(), true);
        expect(onScreen()).toEqual(['new1']);
        expect(store.cfg.introMessageId).toBe('new1');
    });

    it('leaves the old one in place when posting fails, and the next thread still moves it', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        failures = 1;
        await onThreadCreate(thread(), true).catch(() => {});
        expect(onScreen()).toEqual(['old']);
        expect(db.saveGuildConfig).not.toHaveBeenCalled();

        await onThreadCreate(thread({ id: 't2' }), true);
        expect(onScreen()).toEqual(['new1']);
    });

    it('leaves one start message when two are made at nearly the same time', async () => {
        await Promise.all([onThreadCreate(thread(), false), onThreadCreate(thread({ id: 't2' }), true)]);
        expect(onScreen()).toHaveLength(1);
        expect(onScreen()).not.toContain('old');
        expect(onScreen()).toEqual([store.cfg.introMessageId]);
    });
});

describe('a thread that moves nothing', () => {
    it.each([
        ['a private one', { type: ChannelType.PrivateThread }, {}],
        ['one in another channel', { parentId: 'chat', parent: { ...channel, id: 'chat' } }, {}],
        ['one in a server whose setup is not finished', {}, { setupComplete: false }]
    ])('is %s', async (_, threadOver, cfgOver) => {
        Object.assign(store.cfg, cfgOver);
        await onThreadCreate(thread(threadOver), true);
        expect(onScreen()).toEqual(['old']);
        expect(sent).toEqual([]);
    });

    it('is one in a server that was never set up', async () => {
        store.cfg = null;
        await onThreadCreate(thread(), true);
        expect(sent).toEqual([]);
    });
});
