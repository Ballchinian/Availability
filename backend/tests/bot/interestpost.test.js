import { describe, it, expect } from 'vitest';
import { allDms, card, cfg, contextOf, controls, crowd, dmsTo, finish, ID, ids, person, post, soon, store, stored } from './interestWorld.js';
import { messages } from './fakeDiscord.js';
import { startPlan } from '../../src/api/startPlan.js';
import { announceCancel, syncPlan, syncPlanCards } from '../../src/bot/plans/index.js';

describe('starting one', () => {
    it('posts who is interested with one button, and DMs everyone picked once', async () => {
        const body = { interest: true, isPublic: false, name: 'Camping', description: 'A weekend away', participantIds: ['ali', 'bo', 'cy'] };
        const { planId } = await finish(startPlan(contextOf('ali'), 'ali', body));
        await soon(() => {
            expect(allDms().map((m) => m.where).sort()).toEqual(['dm ali', 'dm bo', 'dm cy']);
            expect(stored().openerMessageId).toBeTruthy();
        });

        const { content } = post();
        expect(content).toContain('Camping');
        expect(content).toContain("Ali is seeing who's interested. No dates yet.");
        expect(content).toContain('A weekend away');
        expect(content).toMatch(/\*\*Interested \(1\):\*\* Ali\s*$/m);
        expect(content).not.toMatch(/Still to answer|\bBo\b|\bCy\b/);
        expect(controls(post()).map((c) => [c.label, c.custom_id])).toEqual([["I'm interested", `interest|yes|${planId}`]]);

        const [bo] = dmsTo('bo');
        expect(bo.content).toMatch(/interested/i);
        expect(ids(bo)).toEqual([`interest|yes|${planId}`]);

        const [ali] = dmsTo('ali');
        expect(ali.content).toMatch(/\b1\b/);
        expect(ali.content).toContain('Ali');
        expect(controls(ali).find((c) => c.custom_id === `interest|make|${planId}`).label).toBe('Make it a plan');
    });
});

describe('its messages', () => {
    it('still fit when a crowd with long names is interested', async () => {
        const people = crowd(199).map((id) => person(id, { in: true, cardMessageId: null }));
        const plan = store({ name: 'N'.repeat(90), description: 'd'.repeat(280), participants: [person('ali', { in: true }), ...people] });
        await finish(syncPlan(plan));
        await finish(syncPlanCards(plan, cfg));

        expect(post().content).toContain('**Interested (200):**');
        expect(card('ali').content).toMatch(/\b200\b/);
    });

    it('say it was called off, with nothing left to press', async () => {
        const plan = store({ status: 'cancelled' });
        await finish(announceCancel(plan, 'Ali'));
        await soon(() => expect(post().content).toContain('was called off'));

        const acting = [...messages.values()].flatMap(ids).filter((id) => id.includes(ID));
        expect(acting).toEqual([]);
    });
});
