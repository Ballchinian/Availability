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
    <div>
        <label for="setdate">Which day?</label>
        <input id="setdate" type="date" bind:value={date} min={todayIso} max={maxDate} {...invalidIf(fault === 'date', errorId)} />
    </div>
    <div>
        <label for="settime">Time (optional)</label>
        <input id="settime" type="time" bind:value={time} />
    </div>
</div>

{#if data && days?.scores.some((s) => s.ids.length)}
    <div class="field">
        <span class="group-label">Who is free when?</span>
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
