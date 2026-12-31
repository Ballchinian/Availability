import { describe, it, expect, vi } from 'vitest';
import { PermissionFlagsBits, PermissionsBitField } from 'discord.js';

const members = {
    admin: { permissions: new PermissionsBitField(PermissionFlagsBits.Administrator), roles: { cache: new Set() } },
    manager: { permissions: new PermissionsBitField(PermissionFlagsBits.ManageGuild), roles: { cache: new Set() } },
    planner: { permissions: new PermissionsBitField(), roles: { cache: new Set(['r1']) } },
    guest: { permissions: new PermissionsBitField(PermissionFlagsBits.ManageMessages), roles: { cache: new Set(['r2']) } }
};
vi.mock('../../src/bot/client.js', () => ({
    client: {
        guilds: {
            fetch: async () => ({
                members: {
                    fetch: async (id) => {
                        if (!members[id]) throw new Error('Unknown Member');
                        return members[id];
                    }
                }
            })
        }
    }
}));
vi.mock('../../src/db/guilds.js', () => ({ getGuildConfig: async () => ({ setupComplete: true, plannerRoleId: 'r1' }) }));

const { guildContext } = await import('../../src/api/context.js');

describe('who can start a plan', () => {
    it.each([['admin', true], ['manager', true], ['planner', true], ['guest', false], ['stranger', false]])('%s: %s', async (id, can) => {
        expect((await guildContext('g1', id)).isPlanner).toBe(can);
    });

    it('turns away a page only planners get for everyone else', async () => {
        const open = (id) => guildContext('g1', id, { requirePlanner: true });
        expect((await open('admin')).error).toBeUndefined();
        expect((await open('guest')).error).toBe(403);
        expect((await open('stranger')).error).toBe(403);
    });
});
