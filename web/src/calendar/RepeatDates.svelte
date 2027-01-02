<script lang="ts">
    import { buildMonths, WEEKDAYS, type PlanShape } from './calendar.js';
    import { formatLong } from '../site/format.js';

    let { first, shapes = [] }: { first: string; shapes?: PlanShape[] } = $props();

    const marks = $derived.by(() => {
        const map: Record<string, string> = { [first]: 'first' };
        for (const shape of shapes) map[shape.chosen.date] = 'next';
        return map;
    });

    const dates = $derived(Object.keys(marks).sort());
    const months = $derived(buildMonths(dates[0], dates[dates.length - 1]));

    let at = $state(0);
    const index = $derived(Math.min(at, months.length - 1));
    const shown = $derived(months[index]);

    const spoken = $derived.by(() => {
        const rest = shapes.map((s) => formatLong(s.chosen.date));
        return rest.length ? `${formatLong(first)}, then ${rest.join(', ')}.` : `${formatLong(first)}.`;
    });

    function label(date: string) {
        return marks[date] === 'first' ? `${formatLong(date)}, this one` : `${formatLong(date)}, it comes round again`;
    }
</script>

{#if shown}
    <div class="rcal">
        <div class="rcal-head">
            {#if months.length > 1}
                <button class="ui-button" data-variant="outline" data-size="extra-small" onclick={() => (at = index - 1)} disabled={index === 0} aria-label="Earlier month">&lsaquo;</button>
            {/if}
            <p class="month">{shown.label} {shown.year}</p>
            {#if months.length > 1}
                <button class="ui-button" data-variant="outline" data-size="extra-small" onclick={() => (at = index + 1)} disabled={index >= months.length - 1} aria-label="Later month">&rsaquo;</button>
            {/if}
        </div>

        <div aria-hidden="true">
            <div class="weekdays">
                {#each WEEKDAYS as w (w)}<span>{w}</span>{/each}
            </div>
            <div class="days">
                {#each shown.cells as cell, i (i)}
                    {#if !cell}
                        <span class="pad"></span>
                    {:else}
                        <span
                            class="rday"
                            class:first={marks[cell.date] === 'first'}
                            class:next={marks[cell.date] === 'next'}
                            title={marks[cell.date] ? label(cell.date) : undefined}
                        >{cell.day}</span>
                    {/if}
                {/each}
            </div>
            {#if shapes.length}
                <p class="rkey small">
                    <span class="rswatch first"></span> this one
                    <span class="rswatch next"></span> after it
                </p>
            {/if}
        </div>

        <p class="ui-hidden-text">{spoken}</p>
    </div>
{/if}
