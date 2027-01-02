<script lang="ts">
    import { PLAN_SPANS, TIMES_OF_DAY } from '../site/format.js';
    import type { CompareScreen } from '../site/types.js';
    import DayField from './DayField.svelte';
    import type { PlanDraft } from './draft.svelte.js';

    let { draft, data, fault, errorId, canAsk = false }: {
        draft: PlanDraft;
        data: CompareScreen | null;
        fault: string;
        errorId: string;
        canAsk?: boolean;
    } = $props();
</script>

<fieldset class="field ui-field">
    <legend class="ui-field-label">When?</legend>
    <div class="ui-choices" data-variant="outline">
        {#each PLAN_SPANS as { label, days } (days)}
            <label class="ui-choice"><input type="radio" name="when" checked={draft.when === days} onchange={() => draft.ask(days)} />{label}</label>
        {/each}
        <label class="ui-choice"><input type="radio" name="when" checked={draft.when === 'day'} onchange={() => (draft.mode = 'announce')} />We have a date</label>
        {#if canAsk}
            <label class="ui-choice"><input type="radio" name="when" checked={draft.when === 'interest'} onchange={() => (draft.mode = 'interest')} />Just see who's interested</label>
        {/if}
    </div>
</fieldset>

{#if draft.mode === 'announce'}
    <DayField bind:date={draft.date} bind:time={draft.time} {data} {fault} {errorId} />
{:else if draft.mode === 'collect'}
    <fieldset class="field ui-field">
        <legend class="ui-field-label">What time of day?</legend>
        <div class="ui-choices" data-variant="outline">
            {#each TIMES_OF_DAY as { label, value } (value)}
                <label class="ui-choice"><input type="radio" name="time-of-day" {value} bind:group={draft.timeOfDay} />{label}</label>
            {/each}
        </div>
    </fieldset>
{/if}
