import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { PlanDraft } from '../src/plan-form/draft.svelte.js';

beforeEach(() => {
    vi.useFakeTimers({ now: new Date(2026, 11, 20, 12) });
});
afterEach(() => {
    vi.useRealTimers();
});

const asking = (days: number) => {
    const draft = new PlanDraft();
    draft.name = 'Bowling';
    draft.ask(days);
    return draft;
};

const dated = (draft: PlanDraft) => {
    draft.mode = 'announce';
    draft.date = '2027-02-14';
    draft.time = '19:00';
    return draft;
};

describe('asking about a window', () => {
    it.each([
        [14, '2027-01-03'],
        [28, '2027-01-17'],
        [90, '2027-03-20']
    ])('runs from tomorrow to %i days from today, and knows itself again', (days, end) => {
        const draft = asking(days);
        expect([draft.start, draft.end]).toEqual(['2026-12-21', end]);
        expect(draft.when).toBe(days);
    });

    it('is none of the three once either end is moved', () => {
        const later = asking(28);
        later.start = '2026-12-22';
        expect(later.when).toBeNull();

        const longer = asking(28);
        longer.end = '2027-01-18';
        expect(longer.when).toBeNull();
    });
});

describe('going between a date and a window', () => {
    it('reads as having a date until a window is asked for', () => {
        const draft = dated(asking(28));
        expect(draft.when).toBe('day');
        draft.ask(14);
        expect(draft.mode).toBe('collect');
        expect(draft.when).toBe(14);
    });

    it('sends no window once there is a date', () => {
        const sent = JSON.stringify(dated(asking(28)).body());
        expect(sent).toContain('2027-02-14');
        expect(sent).not.toContain('2026-12-21');
        expect(sent).not.toContain('2027-01-17');
    });

    it('sends no date once it goes back to a window', () => {
        const draft = dated(asking(28));
        draft.ask(14);
        const sent = JSON.stringify(draft.body());
        expect(sent).toContain('2026-12-21');
        expect(sent).toContain('2027-01-03');
        expect(sent).not.toContain('2027-02-14');
    });
});

describe("only seeing who's interested", () => {
    const interest = (draft = new PlanDraft()) => {
        draft.name = 'Bowling';
        draft.guestIds = ['ann'];
        draft.mode = 'interest';
        return draft;
    };
    const sent = (draft: PlanDraft) => JSON.parse(JSON.stringify(draft.body()));

    it('asks for no dates, and for everything else a plan needs', () => {
        const whole = asking(28);
        whole.guestIds = ['ann'];
        const draft = interest();
        draft.start = draft.end = '';
        expect(draft.when).toBe('interest');
        expect(draft.missing()).toEqual(whole.missing());

        whole.name = draft.name = '';
        expect(draft.missing()).toEqual(whole.missing());
    });

    it('sends nothing left over from a window, a date or a repeat', () => {
        const draft = dated(asking(28));
        draft.timeOfDay = 'evening';
        draft.repeatWeeks = 2;
        const body = sent(interest(draft));
        expect(body).toMatchObject({ interest: true, name: 'Bowling', participantIds: ['ann'] });
        for (const gone of ['start', 'end', 'date', 'timeOfDay', 'announce']) expect(body).not.toHaveProperty(gone);
        expect(body.repeatWeeks ?? null).toBeNull();
    });

    it('is left behind once a window is asked for', () => {
        const draft = interest();
        draft.ask(28);
        expect(draft.when).toBe(28);
        expect(sent(draft)).not.toHaveProperty('interest');
        expect(sent(draft)).toMatchObject({ start: '2026-12-21', end: '2027-01-17' });
    });
});

describe('the time of day it looks for', () => {
    const opened = (draft: PlanDraft, plan: Record<string, unknown>) =>
        draft.open({ plan: { name: 'Bowling', description: '', start: '2027-01-02', end: '2027-01-09', status: 'collecting', ...plan }, participants: [], hostIds: [] } as unknown as Parameters<PlanDraft['open']>[0]);

    it('is any until one is picked, and goes only with a window', () => {
        const draft = asking(28);
        expect(draft.body()).toMatchObject({ timeOfDay: 'any' });
        draft.timeOfDay = 'evening';
        expect(draft.body()).toMatchObject({ timeOfDay: 'evening' });
        expect(dated(draft).body()).not.toHaveProperty('timeOfDay');
    });

    it('comes from the plan being edited', () => {
        const draft = new PlanDraft();
        opened(draft, { timeOfDay: 'evening' });
        expect(draft.timeOfDay).toBe('evening');
    });

    it('comes from the plan being copied', () => {
        const draft = new PlanDraft();
        const template = { name: 'Bowling', description: '', participantIds: [], hostIds: [], allowedWeekdays: null, repeatWeeks: null, timeOfDay: 'daytime' };
        draft.copy(template as unknown as Parameters<PlanDraft['copy']>[0], []);
        expect(draft.timeOfDay).toBe('daytime');
    });

    it('counts as a change to the draft', () => {
        const draft = asking(28);
        const before = draft.key();
        draft.timeOfDay = 'evening';
        expect(draft.key()).not.toEqual(before);
    });
});

describe('who can see it', () => {
    it('is everyone until told otherwise, and goes with a window and with a date', () => {
        for (const draft of [asking(28), dated(asking(28))]) {
            expect(draft.body()).toMatchObject({ isPublic: true });
            draft.isPublic = false;
            expect(draft.body()).toMatchObject({ isPublic: false });
        }
    });

    it('counts as a change to the draft', () => {
        const draft = asking(28);
        const before = draft.key();
        draft.isPublic = false;
        expect(draft.key()).not.toEqual(before);
    });

    it.each([true, false])('comes from the plan being copied: %s', (isPublic) => {
        const draft = new PlanDraft();
        draft.isPublic = !isPublic;
        const template = { name: 'Bowling', description: '', participantIds: [], hostIds: [], allowedWeekdays: null, repeatWeeks: null, timeOfDay: 'any', isPublic };
        draft.copy(template as unknown as Parameters<PlanDraft['copy']>[0], []);
        expect(draft.isPublic).toBe(isPublic);
    });
});

describe('whether a plan uses more than the short form shows', () => {
    it('does not when a private plan is opened to edit, where that cannot change', () => {
        const draft = asking(28);
        const plan = { name: 'Bowling', description: '', start: draft.start, end: draft.end, status: 'collecting', allowedWeekdays: null, timeOfDay: 'any', isPublic: false };
        draft.open({ plan, participants: [], hostIds: [] } as unknown as Parameters<PlanDraft['open']>[0]);
        expect(draft.usesMore).toBe(false);
    });

    it('does not for a name, people, a date and a time', () => {
        expect(asking(28).usesMore).toBe(false);
        const draft = dated(asking(28));
        draft.guestIds = ['ann', 'bo'];
        expect(draft.usesMore).toBe(false);
    });

    it.each<[string, (draft: PlanDraft) => void]>([
        ['a description', (d) => (d.description = 'Bring socks')],
        ['a co-host', (d) => (d.hostIds = ['ann'])],
        ['only some weekdays', (d) => (d.dayOn = [true, false, true, true, true, true, true])],
        ['a repeat', (d) => (d.repeatWeeks = 2)],
        ['being private', (d) => (d.isPublic = false)],
        ['a window of its own', (d) => (d.end = '2027-01-18')]
    ])('does for %s', (_what, change) => {
        const draft = asking(28);
        change(draft);
        expect(draft.usesMore).toBe(true);
    });
});
