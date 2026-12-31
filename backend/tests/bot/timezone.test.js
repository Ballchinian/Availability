import { describe, it, expect, vi } from 'vitest';
import { config } from '../../src/config.js';

const db = vi.hoisted(() => ({ getGuildConfig: vi.fn(), saveGuildConfig: vi.fn() }));
vi.mock('../../src/db/guilds.js', () => db);
vi.mock('../../src/db/plans/index.js', () => ({ setGuildPlansTimeZone: async () => 0 }));

const { clockMovedLine, suggestZones, handleTimeZone } = await import('../../src/bot/timezone.js');

describe('changing the clock', () => {
    it.each([['an admin', true, [], 1], ['a planner', false, ['r1'], 1], ['anyone else', false, [], 0]])('by %s', async (who, admin, roles, saves) => {
        vi.clearAllMocks();
        db.getGuildConfig.mockResolvedValue({ setupComplete: true, plannerRoleId: 'r1', timeZone: 'Europe/London' });
        await handleTimeZone({
            inGuild: () => true,
            guildId: 'g1',
            user: { id: 'ali' },
            guild: { members: { fetch: async () => ({ permissions: { has: () => admin }, roles: { cache: new Set(roles) } }) } },
            options: { getString: () => 'Asia/Tokyo' },
            reply: async () => {}
        });
        expect(db.saveGuildConfig).toHaveBeenCalledTimes(saves);
    });
});

describe('clockMovedLine', () => {
    it('says nothing about plans on a server that has none', () => {
        expect(clockMovedLine(0, 'Asia/Tokyo')).toBe('');
    });

    it('reads as one plan for one plan', () => {
        const line = clockMovedLine(1, 'Asia/Tokyo');

        expect(line).toContain('The one plan here keeps the time written on it');
        expect(line).not.toContain('keep the time');
    });

    it('reads as many for many, and counts them', () => {
        const line = clockMovedLine(4, 'Asia/Tokyo');

        expect(line).toContain('All 4 plans here keep the time written on them');
    });

    it('names the new clock as what 8pm now means', () => {
        expect(clockMovedLine(2, 'Asia/Tokyo')).toContain('still at 8pm, now 8pm Asia/Tokyo');
    });
});

describe('suggestZones', () => {
    it('offers something for an empty box, so the option is findable at all', () => {
        expect(suggestZones('').length).toBeGreaterThan(0);
    });

    it('spreads an empty box across the regions rather than the head of the list', () => {
        const regions = new Set(suggestZones('').map((zone) => zone.split('/')[0]));
        expect(regions.size).toBeGreaterThan(5);
    });

    it('opens on the clock this deployment already runs on', () => {
        expect(suggestZones('')[0]).toBe(config.defaultTimeZone);
    });

    it('never offers more than Discord will show', () => {
        expect(suggestZones('a').length).toBeLessThanOrEqual(25);
    });

    it('finds a zone from the middle of its name, and sorts a typed continent first', () => {
        expect(suggestZones('lond')).toContain('Europe/London');
        expect(suggestZones('new_y')).toContain('America/New_York');
        expect(suggestZones('europe/')[0].startsWith('Europe/')).toBe(true);
    });

    it('reads a typed space as the underscore in the name', () => {
        expect(suggestZones('new york')).toContain('America/New_York');
    });

    it('comes back empty rather than guessing', () => {
        expect(suggestZones('zzzznotazone')).toEqual([]);
    });
});
