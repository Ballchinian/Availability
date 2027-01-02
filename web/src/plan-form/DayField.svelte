<script lang="ts">
    import { isoFromNow } from '../calendar/calendar.js';
    import CompareGrid from '../overview/CompareGrid.svelte';
    import { comparePlan } from '../overview/overlap.js';
    import { invalidIf } from '../site/Status.svelte';
    import type { CompareScreen } from '../site/types.js';

    let { date = $bindable(''), time = $bindable(''), data, fault, errorId }: {
        date?: string;
        time?: string;
        data: CompareScreen | null;
        fault: string;
        errorId: string;
    } = $props();

    const todayIso = isoFromNow(0, 'day');
    const maxDate = isoFromNow(2, 'year');
    const days = $derived(data && comparePlan(data));
</script>

<div class="field range">
    <div class="ui-field">
        <label class="ui-field-label" for="setdate">Which day?</label>
        <input class="ui-field-control" id="setdate" type="date" bind:value={date} min={todayIso} max={maxDate} {...invalidIf(fault === 'date', errorId)} />
    </div>
    <div class="ui-field">
        <label class="ui-field-label" for="settime">Time (optional)</label>
        <input class="ui-field-control" id="settime" type="time" bind:value={time} />
    </div>
</div>

{#if data && days?.scores.some((s) => s.ids.length)}
    <div class="field ui-field">
        <span class="ui-field-label">Who is free when?</span>
        <CompareGrid
            start={data.plan.start}
            end={data.plan.end}
            scores={days.scores}
            unansweredByDate={days.unanswered}
            chosenDate={data.plan.chosenDate}
            level={2}
            selectedDate={date}
            onpick={(to) => (date = to)}
        />
    </div>
{/if}
