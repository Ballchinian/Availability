import { describe, it, expect, vi } from 'vitest';
import { render } from 'svelte/server';
import { bare, silent } from './markup.js';
import ClockNote from '../../src/calendar/ClockNote.svelte';
import Status, { invalidIf } from '../../src/site/Status.svelte';
import RangeField from '../../src/plan-form/RangeField.svelte';
import { listNames } from '../../src/site/format.js';

//The clock the device is on, which is all ClockNote asks the browser
const device = vi.hoisted(() => ({ zone: 'America/New_York' }));
vi.mock('../../src/calendar/zone.js', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../../src/calendar/zone.js')>()),
    browserZone: () => device.zone
}));

describe('the clock note', () => {
    const draw = (props: Record<string, unknown>) => render(ClockNote, { props: { zone: 'Europe/London', ...props } }).body;

    it('says what the set time comes to on the reader clock', () => {
        device.zone = 'America/New_York';
        const body = draw({ date: '2026-09-12', time: '19:00' });
        expect(body).toContain('That is 7pm on');
        expect(body).toContain('2pm on Sat 12 Sep 2026');
        expect(body).not.toContain(' are on ');
    });

    it('carries the time over midnight onto the day it lands on', () => {
        device.zone = 'Asia/Tokyo';
        expect(draw({ date: '2026-09-12', time: '23:30' })).toContain('7:30am on Sun 13 Sep 2026');
    });

    //Reykjavik stays on GMT all year, so it agrees with London in January and not in July
    it('asks the two clocks about the day itself', () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-01-15T12:00:00Z'));
        device.zone = 'Atlantic/Reykjavik';
        try {
            const body = draw({ date: '2026-07-12', time: '19:00' });
            expect(body).toContain('Europe/London (GMT+1)');
            expect(body).toContain('6pm on Sun 12 Jul 2026');
            expect(draw({ date: '2027-01-10', time: '19:00' })).not.toContain('<p');
        } finally {
            vi.useRealTimers();
        }
    });

    it('still names the clock for a page of times', () => {
        device.zone = 'America/New_York';
        expect(draw({ what: 'The days and hours here' })).toContain('The days and hours here are on');
    });

    it('says nothing to someone already on the plan clock', () => {
        device.zone = 'Europe/London';
        expect(draw({ date: '2026-09-12', time: '19:00' })).not.toContain('<p');
    });
});

describe('a status line', () => {
    const draw = (props: Record<string, unknown>) => bare(render(Status, { props: { class: 'status', ...props } }).body);

    it('reads an error out straight away', () => {
        const body = draw({ msg: 'That went wrong.', error: true });
        expect(body).toContain('<span role="alert">That went wrong.</span><span role="status"></span>');
        expect(body).toMatch(/class="status error"/);
    });

    it('reads a result out once the reader is free', () => {
        expect(draw({ msg: 'Saved.' })).toContain('<span role="alert"></span><span role="status">Saved.</span>');
    });

    it('is there with nothing to say, taking no room', () => {
        expect(draw({})).toMatch(silent);
    });
});

describe('a field at fault', () => {
    it('is marked invalid and described by the error line', () => {
        expect(invalidIf(true, 'form-error')).toEqual({ 'aria-invalid': true, 'aria-describedby': 'form-error' });
    });

    it('carries nothing once it is not', () => {
        expect(invalidIf(false, 'form-error')).toEqual({});
    });

    it('marks only the date the range error is about', () => {
        const body = render(RangeField, { props: { fault: 'end', errorId: 'form-error' } }).body;
        expect(body).toMatch(/<input id="end"[^>]*aria-invalid="true" aria-describedby="form-error"/);
        expect(body).not.toMatch(/<input id="start"[^>]*aria-invalid/);
    });
});

describe('a few names', () => {
    it('read the way they are said', () => {
        expect(listNames(['Ali'])).toBe('Ali');
        expect(listNames(['Ali', 'Sam'])).toBe('Ali and Sam');
        expect(listNames(['Ali', 'Sam', 'Jo'])).toBe('Ali, Sam and Jo');
        expect(listNames([])).toBe('');
    });
});
