import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import { bare } from './markup.js';
import RemindPanel from '../../src/overview/RemindPanel.svelte';
import Standing from '../../src/overview/Standing.svelte';
import AnswerBoard, { owing, askAside, askedLine, updatedLine } from '../../src/overview/AnswerBoard.svelte';
import AttendanceBoard, { invitedLine } from '../../src/overview/AttendanceBoard.svelte';
import type { CompareScreen, Participant } from '../../src/site/types.js';

describe('the attendance board', () => {
    const person = (userId: string, vote: Participant['vote']): Participant => ({
        userId,
        displayName: userId.toUpperCase(),
        avatarUrl: '',
        confirmed: true,
        vote,
        voteReason: null,
        override: null,
        invited: true
    });
    const draw = (extra: Participant[] = []) =>
        render(AttendanceBoard, {
            props: {
                planId: 'ab12cd34ef',
                chosenDate: '2026-08-12',
                participants: [person('a', 'yes'), person('b', null), ...extra],
                onmoved: async () => {}
            }
        }).body;

    //Kept on the list for a change of mind, but nothing asks them, so they are not waited on
    it("puts someone who said it is not for them under can't make it, with their reason", () => {
        const body = bare(draw([{ ...person('c', null), in: false, inReason: 'Away' }]));
        expect(body).toContain("<h3>Waiting to answer (1)</h3>");
        expect(body).toContain("<h3>Can't make it (1)</h3>");
        expect(body).toMatch(/>C\s+<span class="muted small">\(said it's not for them\)<\/span>\s*<span class="muted small">\(Away\)<\/span>/);
    });

    it('says who moved someone back to waiting', () => {
        const body = bare(draw([{ ...person('c', null), sentBack: { byName: 'Ali' } }]));
        expect(body).toMatch(/data-user="c"[^>]*>C\s+<span class="muted small">\(moved back by Ali\)<\/span>/);
    });

    it('says the yes/no reached them only when the DM landed', () => {
        expect(invitedLine('Ann', true)).toBe('Invited Ann. They have the yes/no in their DMs.');
        expect(invitedLine('Ann', false)).not.toContain('in their DMs');
        expect(invitedLine('Ann', false)).toContain('thread');
    });

    //Nothing else on the page can show it, and it says where they can still be reached
    it('says whose DMs are closed beside their name, in a column or off the day', () => {
        const body = draw([{ ...person('c', null), dmsClosed: true }, { ...person('d', null), invited: false, dmsClosed: true }]);
        expect(body.match(/\(DMs closed, only reachable in the thread\)/g)).toHaveLength(2);
        //A space at the start of an {#if} is dropped, which read out as "Jo(DMs closed"
        expect(body.replace(/<[^>]*>/g, '')).not.toMatch(/\S\(DMs closed/);
        expect(draw()).not.toContain('DMs closed');
    });
});

//A set plan's page is the yes/no page however it got its day
describe('where a set plan stands', () => {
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
    const screen = (start: string, end: string, participants: Participant[]): CompareScreen => ({
        plan: {
            planId: 'ab12cd34ef',
            name: 'Bowling',
            description: '',
            start,
            end,
            status: 'closed',
            allowedWeekdays: null,
            guildName: 'The server',
            chosenDate: '2026-08-12',
            chosenTime: '19:00',
            chosenNote: null,
            timeZone: 'America/New_York',
            guildId: 'g1',
            probeActive: true,
            repeatWeeks: null,
            repeatedFrom: null,
            repeatedInto: null,
            threadUrl: null
        },
        participants,
        youAreIn: false,
        confirmedCount: participants.filter((p) => p.confirmed).length,
        totalParticipants: participants.length,
        freeByDate: {},
        history: []
    });
    const draw = (data: CompareScreen) =>
        bare(render(Standing, { props: { planId: 'ab12cd34ef', data, onmoved: async () => {} } }).body);

    const collected = screen('2026-08-01', '2026-08-30', [
        person('ann', { confirmed: true, vote: 'yes' }),
        person('bo', { confirmed: true }),
        person('cy'),
        person('di', { confirmed: true, invited: false })
    ]);
    const setFromTheStart = screen('2026-08-12', '2026-08-12', [person('ann', { vote: 'yes' }), person('bo'), person('cy')]);

    it('draws the same page either way, apart from the not-invited list', () => {
        const withList = draw(collected);
        expect(withList).toContain('class="uninvited"');
        expect(withList.replace(/<div class="uninvited">[\s\S]*?<\/ul><\/div>/, '')).toBe(draw(setFromTheStart));
    });

    it('says who the nudge reaches', () => {
        expect(draw(collected)).toContain('Nudge the 2 still to answer');
    });
});

describe('the nudge', () => {
    const waiting = ['ann', 'bo'].map((userId) => ({
        userId,
        displayName: userId.toUpperCase(),
        avatarUrl: '',
        confirmed: false,
        vote: null,
        voteReason: null,
        override: null,
        invited: true
    }));

    //The column above names them, so the button only says how many it reaches
    it('says how many it reaches and names nobody', () => {
        const body = render(RemindPanel, { props: { planId: 'ab12cd34ef', waiting } }).body;
        expect(body).toContain('Nudge the 2 still to answer');
        expect(body).not.toContain('Still out');
    });
});

describe('who has answered before there is a day', () => {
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
        person('ann', { in: true, standing: 'done', updatedAt: new Date(Date.now() - 2 * 86400000).toISOString() }),
        person('bo', { in: true, standing: 'days-left', daysLeft: 3 }),
        person('cy', { in: true, standing: 'no-dates', sentBack: { byName: 'Ali' } }),
        person('di', { in: null, standing: 'not-said', dmsClosed: true }),
        person('ed', { in: false, standing: 'out', inReason: 'Away' })
    ];
    const draw = (props: Record<string, unknown> = {}) =>
        bare(render(AnswerBoard, { props: { planId: 'ab12cd34ef', participants: crowd, onmoved: async () => {}, ...props } }).body);
    //Each column as far as the next one, and the names in it in the order they are drawn
    const columns = (body: string) => body.split('<div class="bcol">').slice(1);
    const namesIn = (column: string) => [...column.matchAll(/<(?:button|span) class="b(?:chip|static)"[^>]*>([A-Z]+)/g)].map((m) => m[1]);

    it('heads each of the three columns with how many are in it, and says so when one has nobody', () => {
        const body = draw({ participants: crowd.slice(0, 2) });
        expect(body).toContain('<h3>Answered every day (1)</h3>');
        expect(body).toContain('<h3>Still to answer (1)</h3>');
        expect(body).toMatch(/<h3>Can't make it \(0\)<\/h3>\s*<ul>\s*<li class="bempty">Nobody here\.<\/li><\/ul>/);
    });

    it('puts each standing in the right column, whoever has not said leading the ones still to answer', () => {
        const [answered, owed, out] = columns(draw());
        expect(answered).toContain('<h3>Answered every day (1)</h3>');
        expect(namesIn(answered)).toEqual(['ANN']);
        expect(owed).toContain('<h3>Still to answer (3)</h3>');
        expect(namesIn(owed)).toEqual(['DI', 'BO', 'CY']);
        expect(out).toContain("<h3>Can't make it (1)</h3>");
        expect(namesIn(out)).toEqual(['ED']);
    });

    it('says what each one still owes beside their name, then what the column cannot', () => {
        const body = draw();
        expect(body).toMatch(/>ANN\s+<span class="muted small">calendar updated 2 days ago<\/span>/);
        expect(body).toMatch(/>BO\s+<span class="muted small">3 days left<\/span>/);
        expect(body).toMatch(/>CY\s+<span class="muted small">no dates yet, moved back by Ali<\/span>/);
        expect(body).toMatch(/>DI\s+<span class="muted small">hasn't said if they're in, DMs closed, only reachable in the thread<\/span>/);
        expect(draw({ participants: [person('bo', { in: true, standing: 'days-left', daysLeft: 1 })] })).toContain('1 day left');
    });

    //One column holds both kinds now, so the line goes by the person and not by where they are listed
    it('says what asking again does to that person', () => {
        expect(askAside(crowd[3])).toBe("I'll DM them now. They can answer whenever they like.");
        for (const joined of crowd.slice(0, 3)) expect(askAside(joined)).toBe("I'll DM them now. Their calendar stops counting here until they save again.");
    });

    //They get no DMs at all, so there is nothing to ask, and only whoever runs the plan sees why
    it('gives someone who said no their reason and nothing to press', () => {
        const body = draw();
        expect(body).toMatch(/<span class="bstatic">ED\s+<span class="muted small">Away<\/span><\/span>/);
        expect(body.match(/class="bchip"/g)).toHaveLength(4);
    });

    it('offers nothing on a plan that was called off', () => {
        expect(draw({ readOnly: true })).not.toContain('bchip');
    });

    //With nothing else to do to them, the name itself is the way to their days
    it('leaves a name as the way to their days once nothing can be asked, for anyone whose days can be seen', () => {
        const body = draw({ readOnly: true, viewable: new Set(['ann']) });
        expect(body).toMatch(/<button class="bchip" data-user="ann" aria-haspopup="dialog">ANN/);
        expect(body.match(/class="bchip"/g)).toHaveLength(1);
        expect(body).not.toContain('aria-expanded');
    });

    //The press on a name already opens the row for whoever runs the plan, so their days are a button in it
    it('keeps a name opening its row for whoever runs the plan', () => {
        const body = draw({ viewable: new Set(['ann', 'bo', 'cy']) });
        expect(body.match(/aria-expanded="false"/g)).toHaveLength(4);
        expect(body).not.toContain('aria-haspopup');
    });

    it('nudges whoever still has to say or fill in days', () => {
        expect(owing(crowd).map((p) => p.userId)).toEqual(['bo', 'cy', 'di']);
    });

    it('reads an older backend by who filled in', () => {
        const old = [person('ann', { confirmed: true }), person('bo')];
        expect(owing(old).map((p) => p.userId)).toEqual(['bo']);
    });

    it('claims the DM only when it landed', () => {
        expect(askedLine('Ann', true)).toBe('Asked Ann again. I DMed them.');
        expect(askedLine('Ann', false)).toBe("Asked Ann again, but I couldn't DM them. They can still answer in the thread.");
    });

    it('says how long since a calendar was saved', () => {
        expect([0, 1, 5].map(updatedLine)).toEqual(['calendar updated today', 'calendar updated yesterday', 'calendar updated 5 days ago']);
        expect(updatedLine(null)).toBe('');
    });
});

describe('the board, read rather than worked', () => {
    const person = (userId: string, over: Partial<Participant> = {}): Participant => ({
        userId,
        displayName: userId.toUpperCase(),
        avatarUrl: '',
        confirmed: true,
        vote: null,
        voteReason: null,
        override: null,
        invited: true,
        ...over
    });
    const people = [
        person('a', { vote: 'no', voteReason: 'Working late' }),
        person('b', { vote: 'yes', override: 'no', dmsClosed: true }),
        person('c', { sentBack: { byName: 'Ali' } }),
        person('d', { in: false, inReason: 'Away' }),
        person('e', { invited: false })
    ];
    const draw = (props: Record<string, unknown>) =>
        bare(render(AttendanceBoard, { props: { planId: 'ab12cd34ef', chosenDate: '2026-08-12', participants: people, onmoved: async () => {}, ...props } }).body);

    //Even with everything a host is sent in hand, which a guest never is
    it('shows a guest each person in their column and nothing beside the name', () => {
        const body = draw({ host: false });
        expect(body).toContain("<h3>Can't make it (3)</h3>");
        expect(body.match(/<span class="bstatic">/g)).toHaveLength(4);
        for (const gone of ['<button', 'Working late', 'Away', '(said', 'moved back', 'DMs closed', 'Not invited to this date']) {
            expect(body).not.toContain(gone);
        }
    });

    it('shows whoever ran a plan that is over all of it, with nothing to press', () => {
        const body = draw({ readOnly: true });
        expect(body).not.toContain('<button');
        expect(body).toContain('(Working late)');
        expect(body).toContain('(said coming)');
        expect(body).toContain('(moved back by Ali)');
        expect(body).toMatch(/<li class="plain"><span>E\s*<\/span>\s*<\/li>/);
    });
});

describe('who has answered, for a guest', () => {
    const body = bare(
        render(AnswerBoard, {
            props: {
                planId: 'ab12cd34ef',
                host: false,
                onmoved: async () => {},
                participants: [
                    { userId: 'bo', displayName: 'BO', avatarUrl: '', confirmed: false, vote: null, voteReason: null, override: null, invited: true, in: true, standing: 'days-left', daysLeft: 3, dmsClosed: true, sentBack: { byName: 'Ali' }, updatedAt: new Date().toISOString() },
                    { userId: 'di', displayName: 'DI', avatarUrl: '', confirmed: false, vote: null, voteReason: null, override: null, invited: true, in: null, standing: 'not-said', dmsClosed: true },
                    { userId: 'ed', displayName: 'ED', avatarUrl: '', confirmed: false, vote: null, voteReason: null, override: null, invited: true, in: false, standing: 'out', inReason: 'Away' }
                ]
            }
        }).body
    );

    it('has what someone still owes and nothing else beside a name', () => {
        expect(body).toMatch(/<span class="bstatic">BO\s+<span class="muted small">3 days left<\/span><\/span>/);
        expect(body).toMatch(/<span class="bstatic">DI\s+<span class="muted small">hasn't said if they're in<\/span><\/span>/);
        for (const gone of ['Away', 'moved back', 'DMs closed', 'calendar updated', 'bchip']) expect(body).not.toContain(gone);
    });
});
