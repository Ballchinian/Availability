import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import { bare } from './markup.js';
import PlanOverview from '../../src/overview/PlanOverview.svelte';
import type { ComparePlan, CompareScreen, Participant } from '../../src/site/types.js';

const noDates = { start: null, end: null } as unknown as Pick<ComparePlan, 'start' | 'end'>;

const person = (userId: string, over: Partial<Participant> = {}): Participant => ({
    userId,
    displayName: userId.toUpperCase(),
    avatarUrl: '',
    confirmed: false,
    vote: null,
    voteReason: null,
    override: null,
    invited: true,
    in: null,
    ...over
});
const asked = [person('ann', { in: true }), person('bo', { in: true }), person('cy'), person('di', { in: false })];
const you = (interested: boolean) => ({ vote: null, invited: true, interested });

const screen = (over: Partial<CompareScreen> = {}, plan: Partial<ComparePlan> = {}): CompareScreen => ({
    plan: {
        planId: 'ab12cd34ef',
        name: 'Bowling',
        description: 'Bring socks',
        ...noDates,
        status: 'interest',
        allowedWeekdays: null,
        timeOfDay: 'any',
        guildName: 'The server',
        chosenDate: null,
        chosenTime: null,
        chosenNote: null,
        timeZone: 'Europe/London',
        guildId: 'g1',
        probeActive: false,
        repeatWeeks: null,
        repeatedFrom: null,
        repeatedInto: null,
        threadUrl: 'https://discord.com/channels/g1/t1',
        ...plan
    },
    role: 'host',
    hosts: ['Ali'],
    canTakeOn: false,
    isPlanner: true,
    seesDays: true,
    participants: asked,
    youAreIn: true,
    you: you(true),
    confirmedCount: 0,
    totalParticipants: asked.length,
    freeByDate: {},
    history: [{ type: 'created', at: new Date().toISOString(), by: 'ali', byName: 'Ali' }],
    ...over
});
const guest = { role: 'guest' as const, isPlanner: false };
const draw = (data: CompareScreen) => bare(render(PlanOverview, { props: { planId: 'ab12cd34ef', data, onrefresh: async () => {} } }).body);

describe("the overview of a plan only seeing who's interested", () => {
    it.each([['a host', {}], ['a guest', guest]])('names whoever is interested and nobody else, to %s', (_, who) => {
        const body = draw(screen(who));
        expect(body).toMatch(/\bANN\b/);
        expect(body).toMatch(/\bBO\b/);
        expect(body).not.toMatch(/\b(CY|DI)\b|Nobody yet\./);
    });

    it('says so when nobody is', () => {
        expect(draw(screen({ participants: [person('cy')], you: you(false) }))).toContain('Nobody yet.');
    });

    it.each<[string, Partial<CompareScreen>, [boolean, boolean]]>([
        ["I'm interested to someone asked", { ...guest, you: you(false) }, [true, false]],
        ['Take me off to someone interested', { ...guest, you: you(true) }, [false, true]],
        ["I'm interested to someone who can join", { ...guest, youAreIn: false, canJoin: true, you: null }, [true, false]],
        ['neither to someone running it who is not on it', { youAreIn: false, canJoin: false, you: null }, [false, false]]
    ])('offers %s', (_, who, offered) => {
        const body = draw(screen(who));
        expect([/<button[^>]*>\s*I'm interested\s*<\/button>/.test(body), /<button[^>]*>\s*Take me off\s*<\/button>/.test(body)]).toEqual(offered);
    });

    it('lets only whoever runs it make it a plan', () => {
        expect(draw(screen())).toMatch(/<a [^>]*href="#\/plan\/ab12cd34ef\/edit"[^>]*>\s*Make it a plan\s*<\/a>/);
        const theirs = draw(screen(guest));
        expect(theirs).not.toContain('Make it a plan');
        expect(theirs).not.toContain('#/plan/ab12cd34ef/edit');
    });

    it('has nothing about answers, days, reminders or editing', () => {
        const body = draw(screen());
        expect(body).not.toMatch(/Still to answer|Best days|Edit plan|<button[^>]*>\s*(Remind|Nudge)/);
        expect(body).not.toMatch(/Invalid Date|NaN/);
    });

    it('offers nothing to press once it was called off', () => {
        const body = draw(screen({ you: you(false) }, { status: 'cancelled' }));
        expect(body).toContain('Called off');
        expect(body).not.toMatch(/>\s*(I'm interested|Take me off|Make it a plan)\s*</);
    });
});
