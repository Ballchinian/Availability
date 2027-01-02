<script lang="ts">
    import { buildMonths, stepDay, WEEKDAYS } from '../calendar/calendar.js';
    import { fillTextStyle } from '../calendar/heatmap.js';
    import { formatLong } from '../site/format.js';
    import type { DayScore } from './overlap.js';

    let { start, end, scores, unansweredByDate = {}, chosenDate = null, level = 3, selectedDate = null, onpick }: {
        start: string;
        end: string;
        scores: DayScore[];
        unansweredByDate?: Record<string, string[]>;
        chosenDate?: string | null;
        level?: 2 | 3;
        selectedDate?: string | null;
        onpick: (date: string) => void;
    } = $props();

    const months = $derived(buildMonths(start, end));
    const byDate = $derived(Object.fromEntries(scores.map((s) => [s.date, s])));

    function describe({ date, ids, hours, of }: DayScore) {
        const unanswered = unansweredByDate[date]?.length;
        return [
            `${date === chosenDate ? 'the day this plan is set for. ' : ''}${formatLong(date)}: ${ids.length} of ${of} can make it`,
            ids.length ? `${hours.length}h together` : '',
            unanswered ? `${unanswered} ${unanswered === 1 ? "hasn't" : "haven't"} answered it` : ''
        ].filter(Boolean).join(', ');
    }

    let focusDate = $state('');
    const stop = $derived(
        byDate[focusDate] ? focusDate : selectedDate && byDate[selectedDate] ? selectedDate : scores[0]?.date
    );
    let wrap: HTMLDivElement;
    const uid = $props.id();

    function arrow(e: KeyboardEvent, date: string) {
        if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
        const next = stepDay(date, e.key, (d) => Boolean(byDate[d]), start, end);
        if (next === null) return;
        e.preventDefault();
        focusDate = next;
        wrap.querySelector<HTMLElement>(`[data-date="${next}"]`)?.focus();
    }
</script>

<p class="ui-hidden-text" id="{uid}-keys">Arrow keys move between days.</p>

<div class="grid-wrap" role="group" aria-describedby="{uid}-keys" bind:this={wrap}>
    {#each months as month (month.year + '-' + month.month)}
        <section class="cal">
            <svelte:element this={`h${level}`}>{month.label} {month.year}</svelte:element>
            <div class="weekdays">
                {#each WEEKDAYS as w (w)}<span>{w}</span>{/each}
            </div>
            <div class="days with-hours">
                {#each month.cells as cell, i (i)}
                    {#if !cell}
                        <span class="pad"></span>
                    {:else if !byDate[cell.date]}
                        <span class="day out">{cell.day}</span>
                    {:else}
                        {@const day = byDate[cell.date]}
                        <button
                            class="cday"
                            class:dim={!day.ids.length}
                            class:chosen={selectedDate === cell.date}
                            class:isset={chosenDate === cell.date}
                            style={day.ids.length ? fillTextStyle(day.ids.length, day.of) : ''}
                            aria-label={describe(day)}
                            aria-pressed={selectedDate === cell.date}
                            tabindex={cell.date === stop ? 0 : -1}
                            data-date={cell.date}
                            onclick={() => onpick(cell.date)}
                            onkeydown={(e) => arrow(e, cell.date)}
                            onfocus={() => (focusDate = cell.date)}
                        >
                            <span class="num">{cell.day}{#if chosenDate === cell.date}<svg class="tick" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2 6.5l2.5 2.5L10 3.5" /></svg>{/if}</span>
                            <span class="count">{day.ids.length || ''}</span>
                            <span class="shared">{day.ids.length ? `${day.hours.length}h` : ''}</span>
                        </button>
                    {/if}
                {/each}
            </div>
        </section>
    {/each}
</div>
