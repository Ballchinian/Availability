import type { CompareScreen, PlanTemplate } from '../site/types.js';
import { chosenDays } from './WeekdayPicker.svelte';

//The field a form's error line is about, empty when it is about the form as a whole
export interface Fault {
    field: string;
    msg: string;
}

/*
    A plan as the form has it, whether it is being made, copied off another or edited.
    Hosts leave out whoever is filling it in, who always runs it and so is never offered.
*/
export class PlanDraft {
    //Collect availability to find a day, or announce a plan whose day is already set
    mode = $state<'collect' | 'announce'>('collect');
    name = $state('');
    description = $state('');
    start = $state('');
    end = $state('');
    //Which weekdays a collect plan asks about, indexed Sunday (0) to Saturday (6)
    dayOn = $state<boolean[]>([true, true, true, true, true, true, true]);
    date = $state('');
    time = $state('');
    guestIds = $state<string[]>([]);
    hostIds = $state<string[]>([]);
    //Null is a one off
    repeatWeeks = $state<number | null>(null);
    //Whether the plan being edited already comes round, which it keeps while it goes back to finding a day
    wasRepeating = $state(false);

    get weekdays() {
        return chosenDays(this.dayOn);
    }

    //Everything that would be saved as one comparable string, for telling whether it has changed
    key() {
        return JSON.stringify([
            this.name, this.description, this.mode, this.start, this.end, this.dayOn, this.date, this.time,
            [...this.guestIds].sort(), [...this.hostIds].sort(), this.repeatWeeks
        ]);
    }

    //The first thing the form still needs
    missing(): Fault | null {
        if (!this.name.trim()) return { field: 'name', msg: 'Give the plan a name.' };
        if (this.mode === 'announce') {
            if (!this.date) return { field: 'date', msg: 'Pick the date the plan is on.' };
        } else {
            if (!this.start || !this.end) return { field: this.start ? 'end' : 'start', msg: 'Pick a start and end date.' };
            if (this.end < this.start) return { field: 'end', msg: 'The end date is before the start.' };
            if (this.weekdays.length === 0) return { field: 'days', msg: 'Pick at least one day people can mark.' };
        }
        if (this.guestIds.length === 0) return { field: 'people', msg: 'Pick at least one person.' };
        return null;
    }

    //What the create and edit routes both read
    body() {
        const common = {
            name: this.name.trim(),
            description: this.description.trim(),
            participantIds: this.guestIds,
            hostIds: this.hostIds,
            repeatWeeks: this.mode === 'announce' || this.wasRepeating ? this.repeatWeeks : null
        };
        if (this.mode === 'announce') return { ...common, announce: true, date: this.date, time: this.time || null };
        //All seven days is no restriction, which the api takes as null
        return { ...common, start: this.start, end: this.end, allowedWeekdays: this.weekdays.length === 7 ? null : this.weekdays };
    }

    /*
        Everything about the shape of another plan except when it runs, since a plan made
        again is the same crowd in a different month. Only people still in the server, so
        the picker's count is what actually gets invited.
    */
    copy(from: PlanTemplate, memberIds: string[], me?: string) {
        const here = new Set(memberIds);
        this.name = from.name;
        this.description = from.description;
        this.#allow(from.allowedWeekdays);
        this.guestIds = from.participantIds.filter((id) => here.has(id));
        this.hostIds = (from.hostIds ?? []).filter((id) => here.has(id) && id !== me);
    }

    //A plan already running, every field filled in
    open({ plan, participants, hostIds }: CompareScreen, me?: string) {
        this.name = plan.name;
        //An older plan's note on the day is the end of what it is about now, and saving folds it in
        this.description = [plan.description, plan.chosenNote].filter(Boolean).join(' ').slice(0, 280);
        this.mode = plan.chosenDate ? 'announce' : 'collect';
        //A set plan's stored window is its one day, or the dates it was found in, so asking again starts blank
        this.start = plan.chosenDate ? '' : plan.start;
        this.end = plan.chosenDate ? '' : plan.end;
        this.#allow(plan.allowedWeekdays);
        this.date = plan.chosenDate || '';
        this.time = plan.chosenTime || '';
        this.guestIds = participants.map((p) => p.userId);
        this.hostIds = (hostIds ?? []).filter((id) => id !== me);
        this.repeatWeeks = plan.repeatWeeks;
        this.wasRepeating = Boolean(plan.repeatWeeks);
    }

    /*
        Ready for another plan. The crowd, whoever runs it and the range stay, since a second
        plan is usually the same people again. The repeat goes: inheriting one silently is how
        a one off ends up coming round every fortnight.
    */
    clear() {
        this.name = '';
        this.description = '';
        this.date = '';
        this.time = '';
        this.repeatWeeks = null;
    }

    #allow(weekdays: number[] | null) {
        this.dayOn = this.dayOn.map((_, i) => !weekdays || weekdays.includes(i));
    }
}
