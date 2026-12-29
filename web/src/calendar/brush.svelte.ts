import { formatHours } from './hours.js';

export class Brush {
    hours = $state<number[]>([]);

    get allDay() {
        return this.hours.length === 0;
    }

    mark(selection: Record<string, number[]>, date: string): Record<string, number[]> {
        return date in selection ? selection : { ...selection, [date]: [...this.hours] };
    }

    closed(stored: number[] | undefined, empty: boolean): string {
        const next = stored ?? [];
        if (empty || (next.length === this.hours.length && next.every((h) => this.hours.includes(h)))) return '';
        this.hours = [...next];
        return this.said();
    }

    reset(): string {
        this.hours = [];
        return this.said();
    }

    said() {
        return `New days get ${formatHours(this.hours)}.`;
    }
}
