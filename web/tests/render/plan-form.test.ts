import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import MemberPicker from '../../src/plan-form/MemberPicker.svelte';
import EditReview from '../../src/plan-form/EditReview.svelte';
import WeekdayPicker from '../../src/plan-form/WeekdayPicker.svelte';
import type { EditPreview, Member } from '../../src/site/types.js';

describe('the member picker', () => {
    const members: Member[] = ['ann', 'bob', 'cat'].map((id) => ({ id, username: id, displayName: id.toUpperCase(), avatarUrl: '' }));
    const draw = (selectedIds: string[]) => render(MemberPicker, { props: { members, selectedIds } }).body;

    //Which column someone is in says whether they are invited, so both say how many they hold
    it('counts both columns in words', () => {
        const body = draw(['bob']);
        expect(body).toContain('Members (2)');
        expect(body).toContain('Invited (1)');
    });

    //The name alone does not say which way a press sends them
    it('names each chip for what pressing it does', () => {
        const body = draw(['bob']);
        expect(body).toContain('aria-label="Add ANN"');
        expect(body).toContain('aria-label="Remove BOB"');
        expect(body).not.toContain('title=');
    });

    //The create form's second one, for who else runs the plan, where "Add" and "Invited" would say the wrong thing
    describe('given words of its own', () => {
        const body = render(MemberPicker, {
            props: {
                members,
                selectedIds: ['bob'],
                chosenHead: 'Running it with you',
                addName: (name: string) => `Have ${name} run it too`,
                removeName: (name: string) => `Stop ${name} running it`,
                bulk: false
            }
        }).body;

        //Nobody hands a whole server the running of a plan
        it('has no Add all or Clear', () => {
            expect(body).not.toContain('Add all');
            expect(body).not.toContain('Clear');
            expect(draw(['bob'])).toContain('Add all');
        });
    });

    //Whoever made a plan runs it until they say otherwise, which nobody else can say for them
    it('draws someone who stays picked as no button, with why', () => {
        const body = render(MemberPicker, { props: { members, selectedIds: ['bob', 'cat'], locked: ['bob'], lockedName: 'made the plan' } }).body;
        expect(body).not.toContain('aria-label="Remove BOB"');
        expect(body).toMatch(/<span class="chip selected fixed">[\s\S]*?BOB[\s\S]*?made the plan<\/span>/);
        expect(body).toContain('aria-label="Remove CAT"');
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

    //The post and the line on top of each card say the same thing, so it is drawn once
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

describe('the weekday picker', () => {
    it('says whether each day is on, since the colour is all that shows it', () => {
        const body = render(WeekdayPicker, { props: { dayOn: [true, false, true, true, true, true, true] } }).body;
        expect(body).toContain('aria-pressed="false">Mo</button>');
        expect(body).toContain('aria-pressed="true">Tu</button>');
    });
});
