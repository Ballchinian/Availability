import { describe, it, expect, vi } from 'vitest';
import { render } from 'svelte/server';
import { bare } from './markup.js';
import PlanOverview, { planState, repeatLine } from '../../src/overview/PlanOverview.svelte';
import YourAnswer from '../../src/overview/YourAnswer.svelte';
import { isoFromNow } from '../../src/calendar/calendar.js';
import { formatDate, formatDay, formatLong } from '../../src/site/format.js';
import type { ComparePlan, CompareScreen, Participant } from '../../src/site/types.js';

const device = vi.hoisted(() => ({ zone: 'America/New_York' }));
vi.mock('../../src/calendar/zone.js', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../../src/calendar/zone.js')>()),
    browserZone: () => device.zone
}));

describe('the state of a plan', () => {
    const plan = (over: Partial<ComparePlan> = {}) =>
        ({ status: 'collecting', start: '2026-08-05', end: '2026-08-19', chosenDate: null, chosenTime: null, ...over }) as ComparePlan;
    const set = { status: 'closed' as const, chosenDate: '2026-08-12', chosenTime: '19:00' };

    it('says a plan is still finding its day, and between when', () => {
        expect(planState(plan(), '2026-08-01')).toBe('Finding a day, Wed 5 Aug 2026 to Wed 19 Aug 2026');
        expect(planState(plan(), '2026-08-19')).toBe('Finding a day, Wed 5 Aug 2026 to Wed 19 Aug 2026');
    });

    it('says when every day it asked about has gone', () => {
        expect(planState(plan(), '2026-08-20')).toBe('The dates it asked about have passed');
        expect(planState(plan({ allowedWeekdays: [0, 6] }), '2026-08-17')).toBe('The dates it asked about have passed');
    });

    it('says the day a plan is set for, with its time when it has one', () => {
        expect(planState(plan(set), '2026-08-01')).toBe('Set for Wed 12 Aug 2026 at 7pm');
        expect(planState(plan({ ...set, chosenTime: null }), '2026-08-12')).toBe('Set for Wed 12 Aug 2026');
    });

    it('says a day that has been in the past tense', () => {
        expect(planState(plan(set), '2026-08-13')).toBe('Was on Wed 12 Aug 2026 at 7pm');
    });

    it('says a plan was called off, and what day it had if it had one', () => {
        expect(planState(plan({ status: 'cancelled' }), '2026-08-01')).toBe('Called off');
        expect(planState(plan({ ...set, status: 'cancelled' }), '2026-08-01')).toBe('Called off. It was set for Wed 12 Aug 2026 at 7pm');
    });
});

describe('a plan overview', () => {
    const ahead = (days: number) => isoFromNow(days, 'day');
    const person = (userId: string, over: Partial<Participant> = {}): Participant => ({
        userId,
        displayName: userId.toUpperCase(),
        avatarUrl: '',
        confirmed: false,
        vote: null,
        voteReason: null,
        override: null,
        invited: true,
        ...over
    });
    const crowd = [
        person('ann', { in: true, standing: 'done' }),
        person('bo', { in: true, standing: 'days-left', daysLeft: 3, sentBack: { byName: 'Ali' }, dmsClosed: true }),
        person('flo', { in: false, standing: 'out', inReason: 'Away that week' })
    ];
    const screen = (over: Partial<CompareScreen> = {}, plan: Partial<ComparePlan> = {}): CompareScreen => ({
        plan: {
            planId: 'ab12cd34ef',
            name: 'Bowling',
            description: 'Bring socks',
            start: ahead(3),
            end: ahead(10),
            status: 'collecting',
            allowedWeekdays: null,
            timeOfDay: 'any',
            guildName: 'The server',
            chosenDate: null,
            chosenTime: null,
            chosenNote: null,
            timeZone: 'America/New_York',
            guildId: 'g1',
            probeActive: false,
            repeatWeeks: null,
            repeatedFrom: null,
            repeatedInto: null,
            threadUrl: 'https://discord.com/channels/g1/t1',
            ...plan
        },
        role: 'host',
        hosts: ['Ali', 'Sam'],
        canTakeOn: false,
        isPlanner: true,
        seesDays: true,
        participants: crowd,
        youAreIn: true,
        you: { vote: null, invited: true },
        confirmedCount: 1,
        totalParticipants: (over.participants ?? crowd).length,
        freeByDate: {},
        history: [{ type: 'created', at: new Date().toISOString(), by: 'ali', byName: 'Ali' }],
        ...over
    });
    const set: Partial<ComparePlan> = { status: 'closed', chosenDate: ahead(4), chosenTime: '19:00', probeActive: true };
    const voters = [
        person('ann', { vote: 'yes' }),
        person('bo', { vote: 'no', voteReason: 'Working late' }),
        person('cy', { vote: 'no', override: 'yes' }),
        person('di', { invited: false })
    ];
    const draw = (data: CompareScreen) => {
        device.zone = 'America/New_York';
        return bare(render(PlanOverview, { props: { planId: 'ab12cd34ef', data, onrefresh: async () => {} } }).body);
    };
    const split = (data: CompareScreen) => {
        const body = draw(data);
        const more = body.match(/<details[^>]*>\s*<summary[^>]*>\s*More\s*<\/summary>[\s\S]*<\/details>/)?.[0] ?? '';
        return { body, more, outside: more ? body.replace(more, '') : body };
    };
    const words = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    const guest = { role: 'guest' as const, isPlanner: false };
    const unsaid = person('gus', { in: null, standing: 'not-said' });

    it('says how many have answered, counting whoever is out but nobody with days left or yet to say', () => {
        const { outside } = split(screen({ participants: [...crowd, unsaid] }));
        expect(words(outside)).toContain('2 of 4 have answered');
        expect(outside).not.toContain('Finding a day');
    });

    describe('the best days', () => {
        const four = ['ann', 'bo', 'cy', 'jo'].map((id) => person(id, { in: true, standing: 'done' }));
        const free = (...ids: string[]) => ids.map((userId) => ({ userId, hours: [] as number[] }));
        const evening = (userId: string) => ({ userId, hours: [17, 18, 19] });
        const section = (data: CompareScreen) => {
            const { outside } = split(data);
            const from = outside.search(/<h\d[^>]*>\s*Best days\s*<\/h\d>/);
            const to = outside.search(/<button[^>]*aria-expanded="false"[^>]*>\s*See every day\s*<\/button>/);
            expect(from).toBeGreaterThan(-1);
            expect(to).toBeGreaterThan(from);
            return outside.slice(from, to);
        };
        const rows = (html: string) =>
            [...html.matchAll(/<button[^>]*aria-expanded="(true|false)"[^>]*>([\s\S]*?)<\/button>/g)].map((m) => ({ open: m[1] === 'true', text: words(m[2]) }));
        const mixed = {
            participants: four,
            freeByDate: {
                [ahead(4)]: free('ann'),
                [ahead(5)]: free('ann', 'bo'),
                [ahead(6)]: [evening('ann'), evening('bo'), evening('cy'), { userId: 'jo', hours: [9] }],
                [ahead(7)]: free('ann', 'bo', 'cy', 'jo')
            }
        };

        it('gives a host three rows, best first and open, with who cannot and any shorter hours', () => {
            const [first, second, third, ...rest] = rows(section(screen(mixed)));
            expect(rest).toEqual([]);
            expect([first.open, second.open, third.open]).toEqual([true, false, false]);
            for (const [row, day, count, who] of [
                [first, 7, '4 of 4', /\beveryone\b(?! who answered)/],
                [second, 6, '3 of 4', /not JO\b/],
                [third, 5, '2 of 4', /not CY and JO\b/]
            ] as const) {
                expect(row.text).toContain(formatDay(ahead(day)));
                expect(row.text).toContain(count);
                expect(row.text).toMatch(who);
            }
            expect(second.text).toContain('5pm to 8pm');
            expect(first.text).not.toMatch(/all day|\dpm/);
        });

        it('offers a host the time and the set for the open day alone', () => {
            const html = section(screen(mixed));
            expect(html).toContain('Time (optional)');
            expect([...html.matchAll(/<button[^>]*>\s*Set it to ([^<]*?)\s*<\/button>/g)].map((m) => m[1])).toEqual([formatDay(ahead(7))]);
        });

        it('gives a guest the same rows with nothing to press or set', () => {
            const html = section(screen({ ...guest, ...mixed }));
            const hosts = rows(section(screen(mixed)));
            expect(hosts).toHaveLength(3);
            for (const row of hosts) expect(words(html)).toContain(row.text);
            for (const gone of ['<button', 'Time (optional)', 'Set it to']) expect(html).not.toContain(gone);
        });

        it('says everyone who answered while somebody has still to', () => {
            const day = ahead(5);
            const jo = person('jo', { in: true, standing: 'days-left', daysLeft: 1, unanswered: [[day, day]] });
            const [row] = rows(section(screen({ participants: [...four.slice(0, 3), jo], freeByDate: { [day]: free('ann', 'bo', 'cy') } })));
            expect(row.text).toContain('3 of 3');
            expect(row.text).toContain('everyone who answered');
        });

        it('says so when nobody is free on any day', () => {
            const html = section(screen({ participants: four }));
            expect(html).toContain('No day works for anyone yet.');
            expect(rows(html)).toEqual([]);
        });

        it('gives counts and nobody by name on a plan whose guests cannot see names', () => {
            const day = ahead(5);
            const hidden = { ...guest, participants: four, seesDays: false };
            const some = words(section(screen({ ...hidden, freeByDate: { [day]: free('free0', 'free1') }, unansweredCounts: { [day]: 1 } })));
            const all = words(section(screen({ ...hidden, freeByDate: { [day]: free('free0', 'free1', 'free2', 'free3') } })));
            expect(some).toContain('2 of 3');
            expect(all).toContain('4 of 4');
            for (const text of [some, all]) expect(text).not.toMatch(/everyone|\bnot\b|\b(ANN|BO|CY|JO)\b|free\d/);
        });

        it('keeps the calendar back until it is asked for', () => {
            expect(draw(screen(mixed))).not.toContain(`${formatLong(ahead(6))}:`);
        });
    });

    describe('who is still to answer', () => {
        const listed = (html: string) => (html.includes('Still to answer') ? words(html.slice(html.indexOf('Still to answer'))) : '');

        it('names them and nobody else, with a reminder only a host can send', () => {
            const owed = { participants: [...crowd, unsaid] };
            const host = split(screen(owed)).outside;
            expect(listed(host)).toMatch(/\bBO\b/);
            expect(listed(host)).toMatch(/\bGUS\b/);
            expect(listed(host)).not.toMatch(/\b(ANN|FLO)\b/);
            expect(host).toMatch(/<button[^>]*>\s*Remind\b/);

            const theirs = split(screen({ ...guest, ...owed })).outside;
            expect(listed(theirs)).toMatch(/\bBO\b/);
            expect(theirs).not.toContain('Remind');
        });

        it('is gone once nobody is', () => {
            const { outside } = split(screen({ participants: [crowd[0], crowd[2]] }));
            expect(outside).not.toContain('Still to answer');
            expect(outside).not.toContain('Remind');
        });
    });

    it('keeps their own dates in reach of anyone on the plan, and offers them to nobody else', () => {
        expect(split(screen(guest)).outside).toMatch(/<a [^>]*>\s*Fill in your own dates/);
        expect(draw(screen({ youAreIn: false, you: null }))).not.toContain('Fill in your own dates');
    });

    describe('for someone who can join', () => {
        const joining = { ...guest, canJoin: true, youAreIn: false, you: null };
        const offers = (body: string) => ({
            dates: /<a [^>]*href="#\/plan\/ab12cd34ef"[^>]*>\s*Fill in your dates/.test(body),
            coming: /<button[^>]*>\s*I'm coming\s*<\/button>/.test(body)
        });

        it.each<[string, Partial<ComparePlan>, { dates: boolean; coming: boolean }]>([
            ['a link to fill in their dates while it finds a day', {}, { dates: true, coming: false }],
            ["I'm coming once it has its day", set, { dates: false, coming: true }],
            ['nothing once the day has been', { ...set, chosenDate: ahead(-2) }, { dates: false, coming: false }],
            ['nothing once it is called off', { status: 'cancelled' }, { dates: false, coming: false }]
        ])('offers %s, and no way to say no or leave', (_what, plan, expected) => {
            const body = draw(screen({ ...joining, participants: voters }, plan));
            expect(offers(body)).toEqual(expected);
            expect(body).not.toMatch(/<button[^>]*>\s*Can't make it/);
            expect(body).not.toContain('Leave this plan');
        });
    });

    describe('under More', () => {
        const repeating = { repeatWeeks: 2, repeatBy: 'Ali' };
        const shared = [
            'Run by Ali and Sam',
            'https://discord.com/channels/g1/t1',
            'Answered every day (1)',
            'What has happened',
            'Every other week, set by Ali, once it has a day.'
        ];
        const hosts = [
            '#/plan/ab12cd34ef/edit',
            'Edit plan',
            'Something missing in Discord?',
            'Call it off',
            'Deleting its thread in Discord deletes the plan too.',
            'Away that week'
        ];

        it('holds the rest of the plan for a host, closed', () => {
            const { body, more, outside } = split(screen({}, repeating));
            expect(body.match(/<summary[^>]*>\s*More\s*<\/summary>/g)).toHaveLength(1);
            expect(more).not.toMatch(/^<details[^>]*\sopen/);
            for (const kept of [...shared, ...hosts, 'Plan another like this']) {
                expect(more).toContain(kept);
                expect(outside).not.toContain(kept);
            }
        });

        it('has nothing a host works from for a guest, and another like it only for one who can start plans', () => {
            const { body, more } = split(screen(guest, repeating));
            for (const kept of shared) expect(more).toContain(kept);
            for (const gone of [...hosts, 'Plan another like this', 'Ask again', 'moved back by', 'DMs closed']) expect(body).not.toContain(gone);
            expect(split(screen({ ...guest, isPlanner: true })).more).toContain('Plan another like this');
        });

        it('lets a guest look at the days of anyone who is in, unless the plan is from before they could', () => {
            const { more } = split(screen(guest));
            expect([...more.matchAll(/<button class="bchip" data-user="(\w+)" aria-haspopup="dialog">/g)].map((m) => m[1])).toEqual(['ann', 'bo']);
            expect(draw(screen({ ...guest, seesDays: false }))).not.toContain('bchip');
        });
    });

    it('asks a host for new dates once the old ones have passed, and offers no day', () => {
        const passed = { start: ahead(-10), end: ahead(-3) };
        const past = { freeByDate: { [ahead(-5)]: [{ userId: 'ann', hours: [] }] } };
        const { body, outside } = split(screen(past, passed));
        expect(outside).toContain('The dates it asked about have passed');
        expect(outside).toMatch(/<a [^>]*href="#\/plan\/ab12cd34ef\/edit"[^>]*>\s*Ask about new dates/);
        for (const gone of ['Best days', 'Set it to', 'Fill in your own dates']) expect(body).not.toContain(gone);
        expect(draw(screen({ ...past, ...guest }, passed))).not.toContain('Ask about new dates');
    });

    describe('with a day set', () => {
        const going = { participants: voters, freeByDate: { [ahead(5)]: [{ userId: 'ann', hours: [] }] } };

        it('runs from the day to their own answer to the board, then More', () => {
            const { body, more, outside } = split(screen({ ...guest, ...going }, set));
            const order = [`Set for ${formatDate(ahead(4))} at 7pm`, 'Can you make it?', 'Coming (2)', '<details'].map((s) => body.indexOf(s));
            expect(order).not.toContain(-1);
            expect(order).toEqual([...order].sort((a, b) => a - b));
            expect(outside).toContain("Can't make it (1)");
            expect(more).toContain('Run by Ali and Sam');
            for (const gone of ['Best days', 'See every day', 'Fill in your own dates', 'bchip', 'Working late', '(said', 'Not invited to this date', 'Invite them']) {
                expect(body).not.toContain(gone);
            }
        });

        it('says back the answer they gave', () => {
            expect(draw(screen({ ...going, you: { vote: 'yes', invited: true } }, set))).toContain("You're down as coming.");
        });

        it('asks for an answer only from someone on the plan, while the day is to come', () => {
            for (const quiet of [
                screen(guest),
                screen({ ...guest, ...going }, { ...set, chosenDate: ahead(-2) }),
                screen({ ...guest, ...going }, { ...set, status: 'cancelled' }),
                screen({ ...going, youAreIn: false, you: null }, set)
            ]) {
                expect(draw(quiet)).not.toMatch(/Can you make it\?|Leave this plan/);
            }
        });

        it('says when the next one is, with where it lands drawn, until the plan is over', () => {
            const repeating = { ...set, repeatWeeks: 2, repeatBy: 'Ali' };
            const { more } = split(screen({}, repeating));
            expect(more).toContain(`Every other week, set by Ali. Next one ${formatDate(ahead(18))}, made once this day has been.`);
            expect(more).toContain('class="rcal"');
            expect(draw(screen({}, { ...repeating, chosenDate: ahead(-2) }))).not.toContain('Every other week, set by');
            expect(draw(screen({}, { ...repeating, status: 'cancelled' }))).not.toContain('Every other week, set by');
        });

        it('leaves whoever ran a plan that is over everything to read and nothing to change', () => {
            const been = split(screen(going, { ...set, chosenDate: ahead(-2) }));
            expect(been.outside).toContain(`Was on ${formatDate(ahead(-2))} at 7pm`);
            for (const kept of ['(Working late)', 'Not invited to this date (1)']) expect(been.outside).toContain(kept);
            for (const kept of ['What has happened', 'Deleting its thread in Discord', 'Plan another like this']) expect(been.more).toContain(kept);
            for (const gone of ['bchip', 'Invite them']) expect(been.body).not.toContain(gone);

            const off = split(screen({ freeByDate: going.freeByDate }, { status: 'cancelled' }));
            expect(off.outside).toContain('Called off');
            expect(off.more).toContain('Deleting its thread in Discord');
            for (const gone of ['Edit plan', 'Call it off', 'Remind', 'Nudge', 'Set it to', 'Something missing in Discord', 'Best days']) {
                expect(been.body).not.toContain(gone);
                expect(off.body).not.toContain(gone);
            }
            expect(draw(screen(guest, { status: 'cancelled' }))).not.toContain('Deleting its thread');
        });
    });

    it('offers taking it on in plain sight, to someone who can, while the plan is still going', () => {
        const orphaned = { ...guest, isPlanner: true, hosts: [], canTakeOn: true };
        const { outside } = split(screen(orphaned));
        expect(outside).toContain('Nobody who runs this is still in the server.');
        expect(outside).toMatch(/<button[^>]*>\s*Take it on\s*<\/button>/);
        expect(draw(screen({ ...orphaned, canTakeOn: false }))).not.toContain('Take it on');
        expect(draw(screen(orphaned, { status: 'cancelled' }))).not.toContain('Take it on');
    });

    it('names nobody for a repeat it has no name for', () => {
        expect(repeatLine({ ...screen({}, { ...set, repeatWeeks: 1 }).plan }, [])).toBe(
            'Every week. Nothing follows this one, since the next would land past the two years anything here reaches.'
        );
    });

    it('reads an answer with no role in it as one for whoever runs the plan', () => {
        const { role, hosts, canTakeOn, isPlanner, seesDays, you, ...old } = screen();
        void [role, hosts, canTakeOn, isPlanner, seesDays, you];
        const body = draw(old);
        expect(body).toContain('>Edit plan</a>');
        expect(body).toContain('Plan another like this');
        expect(body).not.toContain('Run by');
        expect(body).not.toContain('Nobody who runs this');
    });
});

describe('your own answer for a set day', () => {
    const draw = (props: Record<string, unknown> = {}) =>
        bare(render(YourAnswer, { props: { planId: 'ab12cd34ef', onanswered: async () => {}, onleft: () => {}, ...props } }).body);

    it('asks, with both answers to give', () => {
        const body = draw();
        expect(body).toContain('Can you make it?');
        expect(body).toMatch(/<button[^>]*>I'm coming<\/button>/);
        expect(body).toMatch(/<button[^>]*>Can't make it<\/button>/);
    });

    it('says where they stand once they have answered, and offers the other answer', () => {
        const yes = draw({ vote: 'yes' });
        expect(yes).toContain("You're down as coming.");
        expect(yes).not.toContain("I'm coming</button>");
        expect(yes).toContain("Can't make it</button>");

        const no = draw({ vote: 'no' });
        expect(no).toContain("You're down as not coming.");
        expect(no).toContain("I'm coming</button>");
        expect(no).not.toContain("Can't make it</button>");
    });

    it('asks nothing of someone left off the day', () => {
        const body = draw({ invited: false });
        expect(body).toContain('You are not on the list for this day.');
        expect(body).not.toContain('Can you make it?');
        expect(body).not.toContain("I'm coming");
    });
});
