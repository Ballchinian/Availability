import { describe, it, expect, vi } from 'vitest';

vi.mock('../../src/bot/client.js', () => ({ client: {} }));

const plan = { planId: 'ab12cd34ef', guildId: 'g1', threadId: 't1', name: 'Board games' };
vi.mock('../../src/db/guilds.js', async (real) => ({
    ...(await real()),
    getGuildConfig: vi.fn(async () => ({ setupComplete: true, plannerRoleId: 'r1' }))
}));
vi.mock('../../src/db/plans/index.js', async (real) => ({
    ...(await real()),
    getPlanByThread: vi.fn(async (threadId) => (threadId === 't1' ? plan : null))
}));

const { attachEvents } = await import('../../src/bot/events.js');
const { overviewUrl } = await import('../../src/bot/util.js');

function fakeClient() {
    const listeners = {};
    attachEvents({ once: () => {}, on: (name, fn) => (listeners[name] = fn) });
    return listeners;
}

function slash(commandName, over = {}) {
    return {
        commandName,
        channelId: 't1',
        guildId: 'g1',
        user: { id: 'bo' },
        guild: { members: { fetch: async () => ({ roles: { cache: { has: () => false } } }) } },
        inGuild: () => true,
        isAutocomplete: () => false,
        isChatInputCommand: () => true,
        isModalSubmit: () => false,
        isMessageComponent: () => false,
        isRepliable: () => true,
        reply: vi.fn(async () => {}),
        ...over
    };
}

describe('running the renamed commands', () => {
    it('answers /overview with a button to the plan overview, planner role or not', async () => {
        const { interactionCreate } = fakeClient();
        const interaction = slash('overview');
        await interactionCreate(interaction);
        expect(interaction.reply).toHaveBeenCalledTimes(1);
        const { content, components } = interaction.reply.mock.calls[0][0];
        expect(content).toBe('**Board games**');
        const [button] = components[0].components;
        expect(button.data).toMatchObject({ label: "See everyone's answers", url: overviewUrl('ab12cd34ef') });
    });

    it('says where /overview goes when it is run outside a plan thread', async () => {
        const { interactionCreate } = fakeClient();
        const interaction = slash('overview', { channelId: 'general' });
        await interactionCreate(interaction);
        const { content, components } = interaction.reply.mock.calls[0][0];
        expect(content).toMatch(/inside a plan's thread/);
        expect(components).toBeUndefined();
    });
});
