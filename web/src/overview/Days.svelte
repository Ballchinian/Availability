<script lang="ts">
    import { inOf } from '../../../shared/coverage.js';
    import ClockNote from '../calendar/ClockNote.svelte';
    import { HOUR_COUNT, formatHours } from '../calendar/hours.js';
    import { formatDay, listNames } from '../site/format.js';
    import type { CompareScreen } from '../site/types.js';
    import CompareGrid from './CompareGrid.svelte';
    import SetDay from './SetDay.svelte';
    import { bestDays, comparePlan, type DayScore } from './overlap.js';

    let { data, host, onsaved }: { data: CompareScreen; host: boolean; onsaved: () => Promise<void> } = $props();

    const days = $derived(comparePlan(data));
    const best = $derived(bestDays(days.scores));
    const uid = $props.id();

    let picked = $state<string | null>();
    const open = $derived(picked === undefined ? best[0]?.date : picked);

    let everyDay = $state(false);
    let gridDate = $state<string | null>(null);
    const gridDay = $derived(days.scores.find((s) => s.date === gridDate));

    function openRow(date: string) {
        picked = open === date ? null : date;
        gridDate = null;
    }

    function openDay(date: string) {
        gridDate = date;
        picked = null;
    }

    function who({ date, ids }: DayScore) {
        if (data.seesDays === false) return '';
        const waiting = days.unanswered[date] ?? [];
        const away = data.participants.filter((p) => inOf(p) === true && !ids.includes(p.userId) && !waiting.includes(p.userId));
        if (away.length) return `not ${listNames(away.map((p) => p.displayName))}`;
        return waiting.length || data.participants.some((p) => inOf(p) === null) ? 'everyone who answered' : 'everyone';
    }

    function about(score: DayScore) {
        const part = score.hours.length && score.hours.length < HOUR_COUNT ? formatHours(score.hours) : '';
        return [who(score), part].filter(Boolean).join(', ');
    }
</script>

{#snippet row(score: DayScore)}
    <strong>{formatDay(score.date)}</strong>
    <span class="good">{score.ids.length} of {score.of}</span>
    <span class="muted">{about(score)}</span>
{/snippet}

<section>
    <h2>Best days</h2>
    <ClockNote zone={data.plan.timeZone} what="The days and hours here" />
    {#each best as score (score.date)}
        {#if host}
            <button class="best" aria-expanded={open === score.date} onclick={() => openRow(score.date)}>
                {@render row(score)}
            </button>
            {#if open === score.date}<SetDay planId={data.plan.planId} date={score.date} {onsaved} />{/if}
        {:else}
            <div class="best">{@render row(score)}</div>
        {/if}
    {:else}
        <p class="ui-quiet-text">No day works for anyone yet.</p>
    {/each}

    <button class="ui-button" data-variant="link" aria-expanded={everyDay} aria-controls="{uid}-all" onclick={() => (everyDay = !everyDay)}>
        {everyDay ? 'Hide every day' : 'See every day'}
    </button>
    <div id="{uid}-all">
        {#if everyDay}
            <CompareGrid
                start={data.plan.start}
                end={data.plan.end}
                scores={days.scores}
                unansweredByDate={days.unanswered}
                selectedDate={gridDate}
                onpick={openDay}
            />
            <div role="status">
                {#if gridDay}<div class="best">{@render row(gridDay)}</div>{/if}
            </div>
            {#if gridDay && host}<SetDay planId={data.plan.planId} date={gridDay.date} {onsaved} />{/if}
        {/if}
    </div>
</section>
