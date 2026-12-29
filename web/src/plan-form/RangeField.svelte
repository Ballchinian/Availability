<script lang="ts">
    import { isoFromNow, isoPlus } from '../calendar/calendar.js';
    import { invalidIf } from '../site/Status.svelte';

    let { start = $bindable(''), end = $bindable(''), min = '', fault = '', errorId = '' }: {
        start?: string;
        end?: string;
        min?: string;
        fault?: string;
        errorId?: string;
    } = $props();

    const maxDate = isoFromNow(2, 'year');
    const floor = $derived(min || isoFromNow(1, 'day'));

    const SPANS = [
        { label: 'Two weeks', endOf: (from: string) => isoPlus(from, 13, 'day') },
        { label: 'A month', endOf: (from: string) => isoPlus(isoPlus(from, 1, 'month'), -1, 'day') },
        { label: 'Rest of the year', endOf: (from: string) => `${from.slice(0, 4)}-12-31` }
    ];

    function setSpan(endOf: (from: string) => string) {
        const from = start || floor;
        const to = endOf(from);
        start = from;
        end = to > maxDate ? maxDate : to;
    }
</script>

<fieldset class="field">
    <legend class="group-label">Which dates should I ask about?</legend>
    <div class="quick-row">
        {#each SPANS as span (span.label)}
            <button type="button" class="quick" onclick={() => setSpan(span.endOf)}>{span.label}</button>
        {/each}
    </div>
    <div class="range">
        <div>
            <label for="start">From</label>
            <input id="start" type="date" bind:value={start} min={floor} max={maxDate} {...invalidIf(fault === 'start', errorId)} />
        </div>
        <div>
            <label for="end">To</label>
            <input id="end" type="date" bind:value={end} min={start || floor} max={maxDate} {...invalidIf(fault === 'end', errorId)} />
        </div>
    </div>
</fieldset>
