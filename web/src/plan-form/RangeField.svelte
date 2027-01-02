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

<fieldset class="field ui-field">
    <legend class="ui-field-label">Exact dates</legend>
    <div class="range">
        <div class="ui-field">
            <label class="ui-field-label" for="start">From</label>
            <input class="ui-field-control" id="start" type="date" bind:value={start} {min} max={maxDate} {...invalidIf(fault === 'start', errorId)} />
        </div>
        <div class="ui-field">
            <label class="ui-field-label" for="end">To</label>
            <input class="ui-field-control" id="end" type="date" bind:value={end} min={start || min} max={maxDate} {...invalidIf(fault === 'end', errorId)} />
        </div>
    </div>
</fieldset>
