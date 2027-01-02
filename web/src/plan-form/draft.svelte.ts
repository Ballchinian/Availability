import type { CompareScreen, PlanTemplate } from '../site/types.js';
import { isoFromNow } from '../calendar/calendar.js';
import { PLAN_SPANS } from '../site/format.js';
import { inOf } from '../../../shared/coverage.js';
import type { TimeOfDay } from '../../../shared/dates.js';
import { chosenDays } from './WeekdayPicker.svelte';

export interface Fault {
    field: string;
    msg: string;
}

export class PlanDraft {
    mode = $state<'collect' | 'announce' | 'interest'>('collect');
    name = $state('');
    description = $state('');
    start = $state('');
    end = $state('');
    dayOn = $state<boolean[]>([true, true, true, true, true, true, true]);
    timeOfDay = $state<TimeOfDay>('any');
    date = $state('');
    time = $state('');
    isPublic = $state(true);
    guestIds = $state<string[]>([]);
    hostIds = $state<string[]>([]);
    repeatWeeks = $state<number | null>(null);
    wasRepeating = $state(false);

    get weekdays() {
        return chosenDays(this.dayOn);
    }

    get when(): number | 'day' | 'interest' | null {
        if (this.mode === 'announce') return 'day';
        if (this.mode === 'interest') return 'interest';
        if (this.start !== isoFromNow(1, 'day')) return null;
        return PLAN_SPANS.find(({ days }) => this.end === isoFromNow(days, 'day'))?.days ?? null;
    }

    get usesMore() {
        return Boolean(this.description || !this.isPublic || this.hostIds.length || this.repeatWeeks || this.weekdays.length < 7 || this.when === null);
    }

    ask(days: number) {
        this.mode = 'collect';
        this.start = isoFromNow(1, 'day');
        this.end = isoFromNow(days, 'day');
    }

    key() {
        return JSON.stringify([
            this.name, this.description, this.mode, this.start, this.end, this.dayOn, this.timeOfDay, this.date, this.time,
            [...this.guestIds].sort(), [...this.hostIds].sort(), this.repeatWeeks, this.isPublic
        ]);
    }

    missing(): Fault | null {
        if (!this.name.trim()) return { field: 'name', msg: 'Say what you are planning.' };
        if (this.mode === 'announce') {
            if (!this.date) return { field: 'date', msg: 'Pick the date the plan is on.' };
        } else if (this.mode === 'collect') {
            if (!this.start || !this.end) return { field: this.start ? 'end' : 'start', msg: 'Pick a start and end date.' };
            if (this.end < this.start) return { field: 'end', msg: 'The end date is before the start.' };
            if (this.weekdays.length === 0) return { field: 'days', msg: 'Pick at least one day people can mark.' };
        }
        if (this.guestIds.length === 0) return { field: 'people', msg: 'Pick at least one person.' };
        return null;
    }

    body() {
        const common = {
            name: this.name.trim(),
            description: this.description.trim(),
            participantIds: this.guestIds,
            hostIds: this.hostIds,
            isPublic: this.isPublic,
            repeatWeeks: this.mode === 'announce' || this.wasRepeating ? this.repeatWeeks : null
        };
        if (this.mode === 'announce') return { ...common, announce: true, date: this.date, time: this.time || null };
        if (this.mode === 'interest') return { ...common, interest: true };
        return {
            ...common,
            start: this.start,
            end: this.end,
            allowedWeekdays: this.weekdays.length === 7 ? null : this.weekdays,
            timeOfDay: this.timeOfDay
        };
    }

    copy(from: PlanTemplate, memberIds: string[], me?: string) {
        const here = new Set(memberIds);
        this.name = from.name;
        this.description = from.description;
        this.#allow(from.allowedWeekdays);
        this.timeOfDay = from.timeOfDay;
        this.isPublic = from.isPublic;
        this.guestIds = from.participantIds.filter((id) => here.has(id));
        this.hostIds = (from.hostIds ?? []).filter((id) => here.has(id) && id !== me);
    }

    open({ plan, participants, hostIds }: CompareScreen, me?: string) {
        this.name = plan.name;
        this.description = [plan.description, plan.chosenNote].filter(Boolean).join(' ').slice(0, 280);
        this.mode = plan.chosenDate ? 'announce' : 'collect';
        this.start = plan.chosenDate ? '' : plan.start;
        this.end = plan.chosenDate ? '' : plan.end;
        this.#allow(plan.allowedWeekdays);
        this.timeOfDay = plan.timeOfDay;
        this.date = plan.chosenDate || '';
        this.time = plan.chosenTime || '';
        this.guestIds = participants.map((p) => p.userId);
        this.hostIds = (hostIds ?? []).filter((id) => id !== me);
        this.repeatWeeks = plan.repeatWeeks;
        this.wasRepeating = Boolean(plan.repeatWeeks);
    }

    //Nobody has been asked about dates yet, so the form starts as a new plan's does
    openInterest(data: CompareScreen, me?: string) {
        this.open(data, me);
        this.ask(28);
        this.guestIds = data.participants.filter((p) => inOf(p) === true).map((p) => p.userId);
    }

    #allow(weekdays: number[] | null) {
        this.dayOn = this.dayOn.map((_, i) => !weekdays || weekdays.includes(i));
    }
}
