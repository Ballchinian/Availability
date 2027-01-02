import { formatDate, formatTime, describeWeekdays, describeRepeat, listNames } from '../site/format.js';
import { isoOf } from '../calendar/calendar.js';
import type { EditChange, PlanEvent } from '../site/types.js';

function whenOf(date: string, time: string | null): string {
    return formatDate(date) + (time ? ` at ${formatTime(time)}` : '');
}

function plural(count: number, one: string, many: string): string {
    return `${count} ${count === 1 ? one : many}`;
}

function windowOf(change: { start: string; end: string; allowedWeekdays: number[] | null }): string {
    const days = describeWeekdays(change.allowedWeekdays);
    return `${formatDate(change.start)} to ${formatDate(change.end)}${days ? `, ${days} only` : ''}`;
}

export function describeChange(change: EditChange): string {
    switch (change.type) {
        case 'name':
            return `renamed it ${change.to}`;
        case 'description':
            return change.to ? 'changed what it is about' : 'took out what it is about';
        case 'set':
            return `set the day to ${whenOf(change.date, change.time)}`;
        case 'day':
            return `moved the day from ${formatDate(change.from)} to ${whenOf(change.date, change.time)}`;
        case 'time':
            return change.to ? `changed the time to ${formatTime(change.to)}` : 'took the time off';
        case 'collect':
            return `went back out for dates, ${windowOf(change)}`;
        case 'window':
            return `changed the dates to ${windowOf(change)}`;
        case 'timeOfDay':
            return `changed the time of day to ${change.to === 'any' ? 'any time' : change.to}`;
        case 'repeat':
            return change.to ? `set it to come round ${describeRepeat(change.to)}` : 'made this the last time it comes round';
        case 'added':
            return `added ${listNames(change.names)}`;
        case 'removed':
            return `took ${listNames(change.names)} off`;
        case 'hosts':
            return [
                change.added.length ? `had ${listNames(change.added)} run it too` : '',
                change.removed.length ? `stopped ${listNames(change.removed)} running it` : ''
            ].filter(Boolean).join(' and ');
    }
}

export function hasActor(event: PlanEvent): boolean {
    return event.type !== 'repeated' && event.type !== 'repeatended';
}

//Nothing writes voided, range or weekdays any more, but older plans have them stored
export function describeEvent(event: PlanEvent): string {
    switch (event.type) {
        case 'created':
            return event.interest ? "asked who's interested" : 'started the plan';
        case 'made':
            return 'made it a plan';
        case 'chosen':
            return `set the day to ${whenOf(event.date, event.time)}${event.probe ? ', and asked everyone to confirm' : ''}`;
        case 'moved':
            return `moved the day from ${formatDate(event.from)} to ${whenOf(event.date, event.time)}${
                event.probe ? ', and asked everyone to confirm' : ''
            }`;
        case 'voided':
            return `called off ${formatDate(event.from)}${event.reason ? `, because ${event.reason}` : ''}`;
        case 'range':
            return `changed the dates to ${formatDate(event.start)} to ${formatDate(event.end)}`;
        case 'dates':
            return (
                `went back out for dates, ${formatDate(event.start)} to ${formatDate(event.end)}` +
                `${describeWeekdays(event.allowedWeekdays) ? `, ${describeWeekdays(event.allowedWeekdays)} only` : ''}` +
                `${event.added ? `, and added ${plural(event.added, 'person', 'people')}` : ''}`
            );
        case 'weekdays':
            return `changed the days asked about to ${describeWeekdays(event.allowedWeekdays) || 'every day'}`;
        case 'details':
            return event.renamed ? 'edited the title and description' : 'edited the description';
        case 'when':
            return `updated the time or note${event.time ? `, now ${formatTime(event.time)}` : ''}${event.quiet ? ', quietly' : ''}`;
        case 'confirmations':
            return event.active ? 'asked everyone to confirm they are coming' : 'closed the confirmations';
        case 'added':
            return `added ${plural(event.count, 'person', 'people')}`;
        case 'left':
            return 'dropped out';
        case 'rejoined':
            return 'came back to the plan';
        case 'reminded':
            return event.kind === 'vote'
                ? `nudged ${plural(event.count, 'person', 'people')} who had not answered`
                : `nudged ${plural(event.count, 'person', 'people')} for their dates`;
        case 'repeat':
            return event.repeatWeeks ? `set this to come round ${describeRepeat(event.repeatWeeks)}` : 'stopped this coming round again';
        case 'repeated':
            return 'This one came round again as a new plan';
        case 'repeatended':
            return 'This one stopped coming round again, since nobody who runs it can start plans any more';
        case 'cancelled':
            return 'called the plan off';
        case 'tookon':
            return 'took the plan on';
        case 'edited':
            return `${listNames(event.changes.map(describeChange))}${event.quiet ? ', quietly' : ''}`;
    }
}

export function timeAgo(iso: string, now: Date = new Date()): string {
    const then = new Date(iso).getTime();
    if (!Number.isFinite(then)) return '';

    const seconds = Math.max(0, Math.round((now.getTime() - then) / 1000));
    if (seconds < 60) return 'just now';

    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${plural(minutes, 'minute', 'minutes')} ago`;

    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${plural(hours, 'hour', 'hours')} ago`;

    const days = Math.floor(hours / 24);
    if (days < 7) return `${plural(days, 'day', 'days')} ago`;

    return `on ${formatDate(isoOf(new Date(then)))}`;
}
