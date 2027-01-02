import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import { bare } from './markup.js';
import MemberPicker from '../../src/plan-form/MemberPicker.svelte';
import EditReview from '../../src/plan-form/EditReview.svelte';
import WeekdayPicker from '../../src/plan-form/WeekdayPicker.svelte';
import WhenField from '../../src/plan-form/WhenField.svelte';
import { PlanDraft } from '../../src/plan-form/draft.svelte.js';
import type { EditPreview, Member } from '../../src/site/types.js';

describe('the member picker', () => {
    const crowd = (count: number): Member[] =>
        Array.from({ length: count }, (_, i) => ({ id: `u${i}`, username: `user${i}`, displayName: `P${String.fromCharCode(65 + i)}`, avatarUrl: '' }));
    const idsOf = (members: Member[]) => members.map((m) => m.id);
    const draw = (members: Member[], selectedIds: string[], props: Record<string, unknown> = {}) =>
        bare(render(MemberPicker, { props: { label: 'Who is coming?', members, selectedIds, ...props } }).body);
    const removes = (body: string) => [...body.matchAll(/<button[^>]*aria-label="Remove (P[A-Z])"/g)].map((m) => m[1]);
    const bulk = (body: string) => [...body.matchAll(/<button[^>]*>\s*((?:Add|Remove) everyone)\s*<\/button>/g)].map((m) => m[1]);

    it('names its search box with the label it was given', () => {
        const body = draw(crowd(3), []);
        const box = body.match(/<input[^>]*>/)?.[0] ?? '';
        const id = box.match(/ id="([^"]+)"/)?.[1];
        const named = box.includes('aria-label="Who is coming?"') || new RegExp(`<label[^>]* for="${id}"[^>]*>\\s*Who is coming\\?`).test(body);
        expect(named).toBe(true);
    });

    it('draws only the people picked, each a button to take them off, until the box is used', () => {
        const body = draw(crowd(3), ['u1']);
        expect(removes(body)).toEqual(['PB']);
        expect(body).toContain('1 of 3 picked');
        expect(body).not.toContain('PA');
        expect(body).not.toContain('PC');
    });

    it('draws eight in full, and counts the rest past that', () => {
        const eight = draw(crowd(12), idsOf(crowd(8)));
        expect(removes(eight)).toHaveLength(8);
        expect(eight).not.toMatch(/and \d+ more/);

        const ten = draw(crowd(12), idsOf(crowd(10)));
        expect(removes(ten)).toHaveLength(8);
        expect(ten).toMatch(/<button[^>]*>\s*and 2 more\s*<\/button>/);
        expect(ten).toContain('10 of 12 picked');
    });

    it('has one button for everyone, which turns round only once all are picked', () => {
        const three = crowd(3);
        expect(bulk(draw(three, ['u0', 'u1'], { everyone: true }))).toEqual(['Add everyone']);
        expect(bulk(draw(three, idsOf(three), { everyone: true }))).toEqual(['Remove everyone']);
        expect(bulk(draw(three, ['u0']))).toEqual([]);
    });

    it('always draws someone who stays picked, with why and no way to take them off', () => {
        const ten = crowd(10);
        const body = draw(ten, idsOf(ten), { locked: ['u9'], lockedName: 'made the plan' });
        expect(body.replace(/<[^>]*>/g, ' ')).toMatch(/PJ\s+made the plan/);
        expect(body).not.toContain('Remove PJ');
        expect(removes(body)).not.toHaveLength(0);
    });
});

describe('the review before an edit is saved', () => {
    const review: EditPreview = {
        changes: [
            { type: 'name', from: 'Pub quiz', to: 'Quiz night' },
            { type: 'day', from: '2026-10-10', date: '2026-10-17', time: '19:00' },
            { type: 'removed', names: ['Jo'] }
        ],
        settled: 0,
        asked: 5,
        messages: [
            { kind: 'post', to: 'thread', text: "**CHANGED**\n\nAli changed **Pub quiz**:\n- now called **Quiz night**\n- it's on Sat 17 Oct 2026 at 7pm now" },
            { kind: 'card', to: ['Ann', 'Bo'], text: "Ali changed **Pub quiz**:\n- now called **Quiz night**\n- it's on Sat 17 Oct 2026 at 7pm now" },
            { kind: 'took off', to: ['Jo'], text: 'Ali took you off "Pub quiz" in The server.' }
        ],
        quietly: [{ name: 'Ann', why: 'cleared' }]
    };
    const body = render(EditReview, { props: { review, onsave: () => {}, onback: () => {} } }).body;

    it('lists what the save changes', () => {
        expect(body).toContain('Name: Quiz night, was Pub quiz');
        expect(body).toContain('Moved to Sat 17 Oct 2026 at 7pm, from Sat 10 Oct 2026: 5 will be asked');
        expect(body).toContain('Taking Jo off');
    });

    it('shows the thread post once, with everyone it reaches by DM, as Discord draws it', () => {
        expect(body).toContain('In the thread, and on top of the DM to Ann and Bo:');
        expect(body.match(/now called/g)).toHaveLength(1);
        expect(body.replace(/<!--[^>]*-->/g, '')).toContain('<ul><li>now called <strong>Quiz night</strong></li>');
    });

    it('says what goes to someone taken off', () => {
        expect(body).toContain('To Jo:');
        expect(body).toContain('Ali took you off');
    });

    it('names the save for the biggest thing it does, and describes saving quietly by who still hears', () => {
        expect(body).toContain('Save and move it to Sat 17 Oct');
        const quiet = body.match(/aria-describedby="([^"]+)"[^>]*>\s*Save quietly/);
        expect(quiet).not.toBeNull();
        expect(body).toMatch(new RegExp(`id="${quiet![1]}">[^<]*Ann is still DMed, since the day they answered for has moved\\.`));
    });
});

describe('when it is', () => {
    const draw = (mode: PlanDraft['mode'], props = {}) => {
        const draft = new PlanDraft();
        draft.ask(28);
        draft.mode = mode;
        return render(WhenField, { props: { draft, data: null, fault: '', errorId: 'form-error', ...props } }).body;
    };

    it("offers just seeing who's interested only on a new plan", () => {
        expect(draw('collect', { canAsk: true })).toContain("Just see who's interested");
        expect(draw('collect')).not.toContain("Just see who's interested");
    });

    it("asks for no time of day when just seeing who's interested", () => {
        expect(draw('collect', { canAsk: true })).toContain('What time of day?');
        expect(draw('interest', { canAsk: true })).not.toContain('What time of day?');
    });
});

describe('the weekday picker', () => {
    it('ticks the days that are on, and says each name in full', () => {
        const body = render(WeekdayPicker, { props: { dayOn: [true, false, true, true, true, true, true] } }).body;
        const ticked = [...body.matchAll(/<input[^>]*type="checkbox"[^>]*>/g)].filter(([box]) => / checked/.test(box)).map(([box]) => box.match(/aria-label="(\w+)"/)?.[1]);
        expect(ticked).toEqual(['Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
    });
});
