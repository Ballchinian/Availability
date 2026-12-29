import { describe, it, expect, vi } from 'vitest';
import { render } from 'svelte/server';
import { bare } from './markup.js';
import PlanOverview, { planState, repeatLine } from '../../src/overview/PlanOverview.svelte';
import YourAnswer from '../../src/overview/YourAnswer.svelte';
import { isoFromNow } from '../../src/calendar/calendar.js';
import { formatDate, formatLong } from '../../src/site/format.js';
import type { ComparePlan, CompareScreen, Participant } from '../../src/site/types.js';

//The clock the device is on, which is all ClockNote asks the browser
const device = vi.hoisted(() => ({ zone: 'America/New_York' }));
vi.mock('../../src/calendar/zone.js', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../../src/calendar/zone.js')>()),
    browserZone: () => device.zone
}));

//The line under a plan's name: what kind of plan it is, and where it has got to
describe('the state of a plan', () => {
    const plan = (over: Partial<ComparePlan> = {}) =>
        ({ status: 'collecting', start: '2026-08-05', end: '2026-08-19', chosenDate: null, chosenTime: null, ...over }) as ComparePlan;
    const set = { status: 'closed' as const, chosenDate: '2026-08-12', chosenTime: '19:00' };

    it('says a plan is still finding its day, and between when', () => {
        expect(planState(plan(), '2026-08-01')).toBe('Finding a day, Wed 5 Aug 2026 to Wed 19 Aug 2026');
        expect(planState(plan(), '2026-08-19')).toBe('Finding a day, Wed 5 Aug 2026 to Wed 19 Aug 2026');
    });

    //It is still a live plan: whoever runs it can ask about new dates
    it('says when every day it asked about has gone', () => {
        expect(planState(plan(), '2026-08-20')).toBe('The dates it asked about have passed');
        //Weekends only, and Sun 16 is the last one before the window ends on Wed 19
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

/*
    The overview as each kind of person gets it. Whoever runs the plan gets the panels that
    change it. A guest gets the same picture to read and nothing to press, and is shown no
    reason even if one were sent.
*/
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
        totalParticipants: 3,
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
        //The plan's own clock, so no line about the reader's gets in the way
        device.zone = 'America/New_York';
        return bare(render(PlanOverview, { props: { planId: 'ab12cd34ef', data, onrefresh: async () => {} } }).body);
    };
    const guest = { role: 'guest' as const, isPlanner: false };

    it('says what kind of plan it is and where it has got to, then who runs it', () => {
        const body = draw(screen());
        expect(body).toContain(`<p class="muted">Finding a day, ${formatDate(ahead(3))} to ${formatDate(ahead(10))} · The server</p>`);
        expect(body).toContain('Run by Ali and Sam.');
    });

    //Nothing offers a day that has already gone, and every day of this one has
    it('says when the dates it asked about have passed, and stops offering them to fill in', () => {
        const body = draw(screen({}, { start: ahead(-10), end: ahead(-3) }));
        expect(body).toContain('<p class="muted">The dates it asked about have passed · The server</p>');
        expect(body).not.toContain('Fill in your own dates');
        expect(draw(screen())).toContain('Fill in your own dates');
    });

    describe('coming round again', () => {
        const repeating = { ...set, repeatWeeks: 2, repeatBy: 'Ali' };

        it('says how often, who set it, and when the next one is, with where it lands drawn', () => {
            const body = draw(screen({}, repeating));
            expect(body).toContain('<h2>Comes round again</h2>');
            expect(body).toContain(`Every other week, set by Ali. Next one ${formatDate(ahead(18))}, made once this day has been.`);
            expect(body).toContain('class="rcal"');
        });

        it('is the same for a guest', () => {
            expect(draw(screen({ role: 'guest' }, repeating))).toContain('Comes round again');
        });

        it('says nothing once the plan is over, or for a one off', () => {
            expect(draw(screen({}, { ...repeating, chosenDate: ahead(-2) }))).not.toContain('Comes round again');
            expect(draw(screen({}, { ...repeating, status: 'cancelled' }))).not.toContain('Comes round again');
            expect(draw(screen({}, set))).not.toContain('Comes round again');
        });

        //Nothing is made until it has a day, so there is no date to give or calendar to draw
        it('waits for a day on a plan still finding one', () => {
            const body = draw(screen({}, { repeatWeeks: 2, repeatBy: 'Ali' }));
            expect(body).toContain('Every other week, set by Ali, once it has a day.');
            expect(body).not.toContain('class="rcal"');
        });

        //A repeat turned on before anyone was written down as setting it
        it('names nobody it has no name for', () => {
            expect(repeatLine({ ...screen({}, { ...set, repeatWeeks: 1 }).plan }, [])).toBe(
                'Every week. Nothing follows this one, since the next would land past the two years anything here reaches.'
            );
        });
    });

    //The one thing everyone came for, so it keeps the box it had
    it('puts a day still to come in the box', () => {
        expect(draw(screen({}, set))).toMatch(new RegExp(`<div class="prompt good"><p>Set for ${formatDate(ahead(4))} at 7pm · The server</p>`));
    });

    it('gives whoever runs it the ways to change it', () => {
        const body = draw(screen());
        expect(body).toContain('<a class="ghost" href="#/plan/ab12cd34ef/edit">Edit plan</a>');
        expect(body).toContain('Call it off</button>');
        expect(body).toContain('Something missing in Discord?');
        expect(body).toContain('Nudge the 1 still to answer');
        expect(body).toContain('Plan another like this');
        expect(body).toContain('Away that week');
    });

    describe('for a guest', () => {
        it('has no reasons, no Edit plan and no Call it off', () => {
            const body = draw(screen(guest));
            expect(body).not.toContain('Away that week');
            expect(body).not.toContain('Edit plan');
            expect(body).not.toContain('Call it off');
        });

        it('has nothing else a host works from, and nothing that changes anyone', () => {
            const body = draw(screen(guest));
            for (const gone of ['Quiet', 'Nudge', 'aria-expanded', 'Ask again', 'moved back by', 'DMs closed', 'Plan another like this', 'Something missing in Discord']) {
                expect(body).not.toContain(gone);
            }
        });

        //The only thing a guest can press on anyone, and only on someone whose days they are sent
        it('can look at the days of anyone who is in, by their name', () => {
            const body = draw(screen(guest));
            expect(body).toMatch(/<button class="bchip" data-user="ann" aria-haspopup="dialog">ANN\s*<\/button>/);
            expect(body).toMatch(/<button class="bchip" data-user="bo" aria-haspopup="dialog">BO\s+<span class="muted small">3 days left<\/span><\/button>/);
            expect(body).toMatch(/<span class="bstatic">FLO\s*<\/span>/);
        });

        it('is given nobody to look at on a plan from before guests could see days', () => {
            expect(draw(screen({ ...guest, seesDays: false }))).not.toContain('bchip');
        });

        it('still has who runs it, where everyone stands, the days, the thread and their own dates', () => {
            const body = draw(screen(guest));
            expect(body).toContain('Run by Ali and Sam.');
            expect(body).toContain('<h2>Who has answered</h2>');
            expect(body).toContain('<h3>Still to answer (1)</h3>');
            expect(body).toMatch(/BO\s+<span class="muted small">3 days left<\/span>/);
            expect(body).toContain("<h2>Everyone's days</h2>");
            expect(body).toContain('Open the thread in Discord');
            expect(body).toContain('Fill in your own dates');
            expect(body).toContain('What has happened');
        });

        it('offers another plan like it only to one who could start it', () => {
            expect(draw(screen({ ...guest, isPlanner: true }))).toContain('Plan another like this');
        });

        //Once there is a day there are no dates left to fill in
        it('reads the board on a set day, with nobody to move and nobody listed as left off', () => {
            const body = draw(screen({ ...guest, participants: voters, you: { vote: null, invited: true } }, set));
            expect(body).toContain('<h2>Where it stands</h2>');
            expect(body).toContain('<h3>Coming (2)</h3>');
            expect(body).toContain("<h3>Can't make it (1)</h3>");
            for (const gone of ['bchip', 'Working late', '(said', 'Not invited to this date', 'Invite them', 'Fill in your own dates', "Everyone's days"]) {
                expect(body).not.toContain(gone);
            }
        });

        //People on those answered expecting only the planner to see, so a day has its counts and no list under it
        it('gets the grid with nothing under a day on a plan from before guests could see days', () => {
            const day = ahead(5);
            const old = screen({
                ...guest,
                seesDays: false,
                participants: [person('ann', { in: true }), person('bo', { in: true }), person('cy', { in: true })],
                freeByDate: { [day]: [{ userId: 'free0', hours: [] }, { userId: 'free1', hours: [] }] },
                unansweredCounts: { [day]: 1 }
            });
            const body = draw(old);
            expect(body).toContain(`${formatLong(day)}: 2 of 2 free, 24h in common, 1 hasn't answered it`);

            //The panel under the grid is there before a day is picked, waiting to read it out, so it is counted by its line
            const lines = (html: string) => (html.match(/role="status"/g) || []).length;
            expect(lines(body)).toBe(lines(draw({ ...old, seesDays: true })) - 1);
        });
    });

    //The board is for moving other people. Their own word is given here, by guests and by whoever runs it alike.
    describe('their own answer', () => {
        it('is asked of anyone on the list of a day still to come', () => {
            expect(draw(screen({ ...guest, participants: voters }, set))).toContain('Can you make it?');
            expect(draw(screen({ participants: voters, you: { vote: 'yes', invited: true } }, set))).toContain("You're down as coming.");
        });

        it('is not asked while the plan is finding its day, once it is over, or of someone who is not a guest', () => {
            for (const quiet of [
                screen(guest),
                screen({ ...guest, participants: voters }, { ...set, chosenDate: ahead(-2) }),
                screen({ ...guest, participants: voters }, { ...set, status: 'cancelled' }),
                screen({ participants: voters, youAreIn: false, you: null }, set)
            ]) {
                const body = draw(quiet);
                expect(body).not.toContain('Can you make it?');
                expect(body).not.toContain('Leave this plan');
            }
        });
    });

    describe('once it is over', () => {
        const been: Partial<ComparePlan> = { ...set, chosenDate: ahead(-2) };

        it('leaves whoever ran it everything to read and nothing to change', () => {
            const body = draw(screen({ participants: voters }, been));
            expect(body).toContain(`<p class="muted">Was on ${formatDate(ahead(-2))} at 7pm · The server</p>`);
            for (const gone of ['Edit plan', 'Call it off', 'Nudge', 'bchip', 'Invite them', 'Something missing in Discord']) expect(body).not.toContain(gone);
            expect(body).toContain('(Working late)');
            expect(body).toContain('<h3>Not invited to this date (1)</h3>');
            expect(body).toContain('Plan another like this');
            expect(body).toContain('Deleting its thread in Discord clears it for good.');
        });

        it('says how a plan that was called off gets cleared, to whoever ran it', () => {
            const off = screen({}, { status: 'cancelled' });
            expect(draw(off)).toContain('<p class="muted">Called off · The server</p>');
            expect(draw(off)).toContain('Deleting its thread in Discord clears it for good.');
            expect(draw(off)).not.toContain('Call it off');
            expect(draw(screen(guest, { status: 'cancelled' }))).not.toContain('Deleting its thread');
        });
    });

    describe('taking it on', () => {
        const orphaned = { ...guest, isPlanner: true, hosts: [], canTakeOn: true };

        it('is offered where it says nobody is left running the plan', () => {
            const body = draw(screen(orphaned));
            expect(body).toMatch(/Nobody who runs this is still in the server\.\s*<\/p>\s*<div class="takeon"><button class="ghost">Take it on<\/button>/);
        });

        it('is not offered to someone who cannot, or on a plan that is over', () => {
            expect(draw(screen({ ...orphaned, canTakeOn: false }))).not.toContain('Take it on');
            expect(draw(screen(orphaned, { status: 'cancelled' }))).not.toContain('Take it on');
        });
    });

    //For the few minutes a deploy takes, when the answer comes from a backend that only ever answered planners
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

//The overview's side of the buttons on a DM, for anyone on a set day's list
describe('your own answer for a set day', () => {
    const draw = (props: Record<string, unknown> = {}) =>
        bare(render(YourAnswer, { props: { planId: 'ab12cd34ef', onanswered: async () => {}, onleft: () => {}, ...props } }).body);

    it('asks, with both answers to give', () => {
        const body = draw();
        expect(body).toContain('Can you make it?');
        expect(body).toMatch(/<button class="primary">I'm coming<\/button>/);
        expect(body).toMatch(/<button class="ghost danger-btn">Can't make it<\/button>/);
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
