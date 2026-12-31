<script lang="ts">
    import { isoFromNow } from '../calendar/calendar.js';
    import { invalidIf } from '../site/Status.svelte';

    let { start = $bindable(''), end = $bindable(''), min, fault, errorId }: {
        start?: string;
        end?: string;
        min: string;
        fault: string;
        errorId: string;
    } = $props();

    const maxDate = isoFromNow(2, 'year');
</script>

<fieldset class="field">
    <legend class="group-label">Exact dates</legend>
    <div class="range">
        <div>
            <label for="start">From</label>
            <input id="start" type="date" bind:value={start} {min} max={maxDate} {...invalidIf(fault === 'start', errorId)} />
        </div>
        <div>
            <label for="end">To</label>
            <input id="end" type="date" bind:value={end} min={start || min} max={maxDate} {...invalidIf(fault === 'end', errorId)} />
        </div>
    </div>
</fieldset>
