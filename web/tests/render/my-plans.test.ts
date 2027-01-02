import { describe, it, expect, vi } from 'vitest';
import { render } from 'svelte/server';
import { bare } from './markup.js';
import PlanCards from '../../src/my-plans/PlanCards.svelte';
import PlanList from '../../src/calendar/PlanList.svelte';
import StartPlan from '../../src/my-plans/StartPlan.svelte';
import { sortPlans } from '../../src/pages/MyPlans.svelte';
import { belongsOnOverview } from '../../src/pages/PlanDates.svelte';
import { isoFromNow } from '../../src/calendar/calendar.js';
import { formatDate } from '../../src/site/format.js';
import type { PlanScreen, UserGuild, UserPlan } from '../../src/site/types.js';

//The router reads window.location as it loads
vi.mock('svelte-spa-router', () => ({ replace: async () => {}, push: async () => {} }));

describe('a plan card', () => {
    const day = isoFromNow(3, 'day');
    const card = (over: Partial<UserPlan> = {}): UserPlan => ({
        planId: 'ab12cd34ef',
        name: 'Pub quiz',
        guildName: 'Friends',
        status: 'collecting',
        start: day,
        end: isoFromNow(9, 'day'),
        chosenDate: null,
        chosenTime: null,
        timeZone: 'Europe/London',
        inIt: true,
        filledIn: false,
        mine: false,
        role: 'guest',
        hosts: ['Ali'],
        repeatWeeks: null,
        onList: true,
        standing: 'not-said',
        daysLeft: 0,
        movedBack: false,
        datesPassed: false,
        answer: null,
        invited: true,
        readyToPick: false,
        ...over
    });
    const set: Partial<UserPlan> = { status: 'closed', start: day, end: day, chosenDate: day, standing: null };
    const draw = (plan: UserPlan, over = false) => bare(render(PlanCards, { props: { plans: [plan], over } }).body);
    const button = (body: string) => {
        const found = [...body.matchAll(/<a class="ui-button"[^>]* href="([^"]+)">([^<]+)<\/a>/g)];
        expect(found).toHaveLength(1);
        return [found[0][2], found[0][1]];
    };
    const here = '#/plan/ab12cd34ef';

    it.each<[string, Partial<UserPlan>, string, string]>([
        ['someone who has not said', {}, 'Fill in your dates', here],
        ['someone in with days left', { standing: 'days-left', daysLeft: 3 }, 'Fill in 3 days', here],
        ['someone in with no dates yet', { standing: 'no-dates', daysLeft: 7 }, 'Fill in your dates', here],
        ['someone moved back', { standing: 'no-dates', movedBack: true }, 'Go over your dates again', here],
        ['someone who has not answered a set day', set, "Say if you're coming", `${here}/overview`],
        ['whoever runs a plan everyone has answered', { role: 'host', standing: 'done', readyToPick: true }, 'Pick the day', `${here}/overview`],
        ['whoever runs a plan whose dates have passed', { role: 'host', standing: 'done', datesPassed: true }, 'Ask about new dates', `${here}/dates`],
        ['a guest of a plan whose dates have passed', { datesPassed: true }, 'Waiting for new dates', `${here}/overview`],
        ['someone who has answered every day', { standing: 'done' }, 'Overview', `${here}/overview`],
        ['someone who is coming on a set day', { ...set, answer: 'yes' }, 'Overview', `${here}/overview`]
    ])('gives %s the one button for what is next', (_, where, label, href) => {
        expect(button(draw(card(where)))).toEqual([label, href]);
    });

    it('links its title to the overview, whatever the button says', () => {
        expect(draw(card())).toContain(`<a class="name" href="${here}/overview">Pub quiz</a>`);
    });

    it('says where the plan has got to under its name', () => {
        expect(draw(card())).toContain(`Friends · finding a day, ${formatDate(day)} to ${formatDate(isoFromNow(9, 'day'))}`);
        expect(draw(card({ datesPassed: true }))).toContain('Friends · the dates it asked about have passed');
        expect(draw(card(set))).toContain(`Friends · set for ${formatDate(day)}`);
    });

    it('says it in the past tense on Past plans, and asks nothing of anyone there', () => {
        const been = draw(card(set), true);
        expect(been).toContain(`Friends · was on ${formatDate(day)}`);
        expect(button(been)).toEqual(['Overview', `${here}/overview`]);
        expect(draw(card({ status: 'cancelled' }), true)).toContain('Friends · called off');
    });

    it('says a plan that never got a day never got one', () => {
        const body = draw(card({ role: 'host', datesPassed: true }), true);
        expect(body).toContain('Friends · never got a day');
        expect(button(body)).toEqual(['Overview', `${here}/overview`]);
    });

    describe('tags', () => {
        const tag = (text: string) => `<span class="ui-badge" data-variant="quiet">${text}</span>`;

        it('name who else runs a plan, to someone who runs it', () => {
            expect(draw(card({ role: 'host', hosts: ['Sam', 'Jo'] }))).toContain(tag('You run this with Sam and Jo'));
            expect(draw(card({ ...set, role: 'host', hosts: ['Sam'] }), true)).toContain(tag('You ran this with Sam'));
        });

        it('are not there for a guest, or for someone who runs it alone', () => {
            expect(draw(card())).not.toContain('ui-badge');
            expect(draw(card({ role: 'host', hosts: [] }))).not.toContain('ui-badge');
        });

        it('say how often a plan comes round, and when next once it has its day', () => {
            expect(draw(card({ ...set, repeatWeeks: 2 }))).toContain(tag(`Repeats every other week · next ${formatDate(isoFromNow(17, 'day'))}`));
            expect(draw(card({ repeatWeeks: 1 }))).toContain(tag('Repeats every week'));
        });

        it('give the next date for a plan that found its day by asking, too', () => {
            expect(draw(card({ ...set, end: isoFromNow(9, 'day'), repeatWeeks: 2 }))).toContain(tag(`Repeats every other week · next ${formatDate(isoFromNow(17, 'day'))}`));
        });

        it('say nothing of a repeat on Past plans, where the next one is a card of its own', () => {
            expect(draw(card({ ...set, repeatWeeks: 2 }), true)).not.toContain('Repeats');
        });
    });

    describe('from a backend older than the site', () => {
        const old = (over: Partial<UserPlan> = {}): UserPlan => ({
            planId: 'ab12cd34ef',
            name: 'Pub quiz',
            guildName: 'Friends',
            status: 'collecting',
            start: day,
            end: isoFromNow(9, 'day'),
            chosenDate: null,
            chosenTime: null,
            timeZone: 'Europe/London',
            inIt: true,
            filledIn: false,
            mine: false,
            ...over
        });

        it('sends a guest to their dates, by the title and the button alike', () => {
            const body = draw(old());
            expect(button(body)).toEqual(['Fill in your dates', here]);
            expect(body).toContain(`<a class="name" href="${here}">Pub quiz</a>`);
            expect(button(draw(old({ filledIn: true })))).toEqual(['Overview', here]);
        });

        it('sends whoever made it to the overview', () => {
            const body = draw(old({ mine: true, inIt: false }));
            expect(button(body)).toEqual(['Overview', `${here}/overview`]);
            expect(body).toContain(`<a class="name" href="${here}/overview">Pub quiz</a>`);
        });
    });

    describe("only seeing who's interested", () => {
        const interest = { planId: 'interest', status: 'interest', start: null, end: null } as unknown as Partial<UserPlan>;

        it.each<[string, Partial<UserPlan>]>([
            ['a guest who has not said', { standing: 'not-said' }],
            ['a guest with no standing', { standing: null }],
            ['whoever runs it', { role: 'host', standing: null }]
        ])('says so, and asks nothing of %s', (_, where) => {
            const body = draw(card({ ...interest, ...where }));
            expect(body).toContain("seeing who's interested");
            expect(button(body)).toEqual(['Overview', '#/plan/interest/overview']);
            expect(body).not.toMatch(/null|Invalid Date|NaN/);
        });

        it.each([null, 'not-said'] as const)('comes after whatever is waiting on them, with a standing of %s', (standing) => {
            const plans = [card({ ...interest, standing }), card({ planId: 'asks' }), card({ planId: 'answered', standing: 'done' })];
            expect(sortPlans(plans)[0].planId).toBe('asks');
            expect(sortPlans(plans)).toHaveLength(3);
        });
    });

    it('sorts whatever is waiting on them first, then the rest still finding a day, then the days set, soonest first', () => {
        const plans = [
            card({ planId: 'set-later', ...set, chosenDate: isoFromNow(9, 'day'), answer: 'yes' }),
            card({ planId: 'answered', standing: 'done' }),
            card({ planId: 'set-sooner', ...set, answer: 'yes' }),
            card({ planId: 'coming', ...set, chosenDate: isoFromNow(5, 'day') }),
            card({ planId: 'waiting', datesPassed: true }),
            card({ planId: 'in' })
        ];
        expect(sortPlans(plans).map((p) => p.planId)).toEqual(['in', 'coming', 'answered', 'waiting', 'set-sooner', 'set-later']);
    });
});

describe('the start a plan button', () => {
    const guild = (guildId: string, over: Partial<UserGuild> = {}): UserGuild => ({
        guildId,
        guildName: `Server ${guildId}`,
        iconUrl: null,
        setupComplete: true,
        isPlanner: true,
        ...over
    });
    const draw = (guilds: UserGuild[]) => render(StartPlan, { props: { guilds } }).body;

    it('is not there for someone who plans nowhere', () => {
        const body = draw([guild('1', { isPlanner: false }), guild('2', { setupComplete: false })]);
        expect(body).not.toContain('Start a plan');
    });

    it('goes straight to the form when there is one server to plan in', () => {
        const body = draw([guild('1'), guild('2', { isPlanner: false })]);
        expect(body).toMatch(/<a [^>]*href="#\/g\/1"[^>]*>Start a plan<\/a>/);
        expect(body).not.toContain('<button');
        expect(body).not.toContain('Server 2');
    });

    it('asks which server first when there are several, and starts closed', () => {
        const body = draw([guild('1'), guild('2'), guild('3', { setupComplete: false })]);
        expect(body).toMatch(/<button [^>]*aria-expanded="false"[^>]*aria-controls="start-in"/);
        expect(body).toMatch(/<div id="start-in"[^>]* hidden/);
        expect(body).toContain('href="#/g/1"');
        expect(body).toContain('href="#/g/2"');
        expect(body).not.toContain('Server 3');
    });
});

describe('a list of plans', () => {
    const link = (planId: string) => ({ planId, name: planId.toUpperCase() });
    const draw = (ids: string[]) => render(PlanList, { props: { plans: ids.map(link) } }).body.replace(/<!--[^>]*-->/g, '');

    it('reads as a sentence however many there are', () => {
        expect(draw(['a'])).toBe('<a href="#/plan/a">A</a>');
        expect(draw(['a', 'b'])).toBe('<a href="#/plan/a">A</a> and <a href="#/plan/b">B</a>');
        expect(draw(['a', 'b', 'c'])).toBe('<a href="#/plan/a">A</a>, <a href="#/plan/b">B</a> and <a href="#/plan/c">C</a>');
    });
});

describe('the page of a plan that has its day', () => {
    const page = (status: string, role?: 'host' | 'guest') => ({ plan: { status }, role }) as PlanScreen;

    it('hands over to the overview, for a guest and for whoever runs it', () => {
        expect(belongsOnOverview(page('closed', 'guest'))).toBe(true);
        expect(belongsOnOverview(page('closed', 'host'))).toBe(true);
    });

    it('stays where it is while the plan is finding its day, or was called off', () => {
        expect(belongsOnOverview(page('collecting', 'guest'))).toBe(false);
        expect(belongsOnOverview(page('cancelled', 'guest'))).toBe(false);
    });
});
