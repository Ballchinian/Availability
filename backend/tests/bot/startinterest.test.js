import { describe, it, expect, beforeEach, vi } from 'vitest';
import { button, cfg, controls, every, finish, form, ids, links } from './interestWorld.js';
import { messages, planners, put } from './fakeDiscord.js';
import { handleInteraction } from '../../src/bot/interactions.js';
import { overviewUrl } from '../../src/bot/util.js';
import { startPlan } from '../../src/api/startPlan.js';

vi.mock('../../src/api/startPlan.js', () => ({ startPlan: vi.fn() }));

const press = async (customId) => {
    const click = button(customId, 'ali', 'question');
    await finish(handleInteraction(click));
    return click;
};
const send = (visibility, people = ['ali', 'bo']) =>
    finish(handleInteraction(form(`interestform|${visibility}`, 'ali', { on: 'question', text: { name: 'Camping', about: 'A weekend away' }, people })));
const question = () => messages.get('question');

beforeEach(() => {
    vi.clearAllMocks();
    put('question', 't1');
    startPlan.mockResolvedValue({ planId: 'ab12cd34ef', dropped: 0 });
});

describe("pressing Just see who's interested", () => {
    it.each([
        ['public', 'Who should I notify?'],
        ['private', 'Who should I ask?']
    ])('opens a form straight away for a %s one, asking only what it is and "%s"', async (visibility, label) => {
        const click = await press(`start|interest|${visibility}`);

        expect(click.first).toBe('showModal');
        expect(click.modal.custom_id).toBe(`interestform|${visibility}`);
        const fields = every(click.modal.components, (v) => 'custom_id' in v);
        expect(fields.map((f) => f.custom_id).sort()).toEqual(['about', 'name', 'who']);
        expect(every(click.modal, (v) => v.component?.custom_id === 'who')[0].label).toBe(label);

        const who = fields.find((f) => f.custom_id === 'who');
        expect(who.default_values).toEqual([{ id: 'ali', type: 'user' }]);
        expect([who.min_values ?? 1, who.max_values]).toEqual([1, 25]);
        expect(fields.find((f) => f.custom_id === 'name').required).not.toBe(false);
        expect(fields.find((f) => f.custom_id === 'about').required).toBe(false);
    });
});

describe('sending the form', () => {
    it.each([['public', true], ['private', false]])('starts a %s one with no dates', async (visibility, isPublic) => {
        await send(visibility);

        expect(startPlan).toHaveBeenCalledTimes(1);
        const [ctx, userId, body] = startPlan.mock.calls[0];
        expect(ctx.cfg).toBe(cfg);
        expect(userId).toBe('ali');
        expect(body).toMatchObject({ interest: true, isPublic, name: 'Camping', description: 'A weekend away', participantIds: ['ali', 'bo'] });
        expect([body.start, body.end, body.date].map((v) => v ?? null)).toEqual([null, null, null]);
    });

    it('links to its overview, and never to editing it or picking a day', async () => {
        await send('public', ['ali']);
        expect(links(question())).toEqual([overviewUrl('ab12cd34ef')]);
        expect(ids(question())).toEqual([]);
        expect(question().content).not.toContain("Pick a day whenever you're ready.");
    });

    it.each(['public', 'private'])('says why it was turned down and asks again with %s still picked', async (visibility) => {
        startPlan.mockResolvedValue({ status: 429, error: 'Too many plans today.' });
        await send(visibility);

        expect(question().content).toContain('Too many plans today.');
        expect(ids(question())).toContain(`start|interest|${visibility}`);
        const see = controls(question()).find((c) => c.custom_id === 'start|see');
        expect(see.options.filter((o) => o.default).map((o) => o.value)).toEqual([visibility]);
    });

    it('starts nothing for someone who lost the planner role since opening it', async () => {
        planners.clear();
        await send('public');
        expect(startPlan).not.toHaveBeenCalled();
        expect(ids(question())).toEqual([]);
    });
});
