<script lang="ts">
    import { repeatSeries } from '../calendar/calendar.js';
    import { REPEAT_WEEKS, describeRepeat, formatDate } from '../site/format.js';
    import RepeatDates from '../calendar/RepeatDates.svelte';

    let { weeks = $bindable(null), from = null, time = null, canStart = true, was = null, by = null }: {
        weeks?: number | null;
        from?: string | null;
        time?: string | null;
        canStart?: boolean;
        was?: number | null;
        by?: string | null;
    } = $props();

    const series = $derived(
        weeks && from
            ? repeatSeries({ repeatWeeks: weeks, dateRange: { start: from, end: from }, chosenDate: from, chosenTime: time })
            : []
    );

    const every = $derived(was ? describeRepeat(was) : '');
    const standing = $derived(`${every.charAt(0).toUpperCase()}${every.slice(1)}${by ? `, set by ${by}` : ''}${from ? '.' : ', once it has a day.'}`);

    const group = $props.id();
</script>

<div class="field repeat">
    {#if was}
        <fieldset class="ui-field">
            <legend class="ui-field-label">Comes round again</legend>
            <p class="ui-quiet-text">{standing}</p>
            <label class="ui-checkbox">
                <input class="ui-checkbox-box" type="checkbox" checked={weeks === null} onchange={(e) => (weeks = e.currentTarget.checked ? null : was)} />
                Make this the last time it comes round
            </label>
        </fieldset>
    {:else}
        <fieldset class="ui-field">
            <legend class="ui-field-label">Repeats</legend>
            <div class="ui-choices" data-variant="outline">
                <label class="ui-choice"><input type="radio" name={group} value={null} bind:group={weeks} />one off</label>
                {#each REPEAT_WEEKS as w (w)}
                    <label class="ui-choice"><input type="radio" name={group} value={w} bind:group={weeks} disabled={!canStart} />{describeRepeat(w)}</label>
                {/each}
            </div>
            {#if !canStart}<p class="ui-quiet-text">Only admins and planners can make it come round again.</p>{/if}
        </fieldset>
    {/if}
    {#if from && weeks}
        {#if series.length}
            <RepeatDates first={from} shapes={series} />
        {:else}
            <p class="status small">
                Nothing follows it: {describeRepeat(weeks)} on from {formatDate(from)} lands past the two years anything
                here reaches.
            </p>
        {/if}
    {/if}
</div>
