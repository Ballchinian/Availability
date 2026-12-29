<script lang="ts">
    import { onMount } from 'svelte';
    import { recallMiss, rememberMiss } from '../site/remember.js';
    import type { Participant } from '../site/types.js';
    import { unansweredByDate, type FreePerson } from './overlap.js';
    import { inOf } from '../../../shared/coverage.js';
    import { todayIn } from '../calendar/zone.js';
    import ClockNote from '../calendar/ClockNote.svelte';
    import CompareGrid from './CompareGrid.svelte';
    import PickPanel from './PickPanel.svelte';

    let {
        planId,
        start,
        end,
        allowedWeekdays = null,
        freeByDate = {},
        participants = [],
        totalParticipants = 0,
        timeZone = '',
        chosen = null,
        readOnly = false,
        guest = false,
        names = true,
        unansweredCounts = null,
        level = 3,
        selectedDate = $bindable(null),
        onsaved
    }: {
        planId: string;
        start: string;
        end: string;
        allowedWeekdays?: number[] | null;
        freeByDate?: Record<string, FreePerson[]>;
        participants?: Participant[];
        totalParticipants?: number;
        timeZone?: string;
        chosen?: { date: string; time: string; note: string } | null;
        readOnly?: boolean;
        guest?: boolean;
        names?: boolean;
        unansweredCounts?: Record<string, number> | null;
        level?: 2 | 3;
        selectedDate?: string | null;
        onsaved: () => Promise<void>;
    } = $props();

    let missInput = $state(0);
    let missAllowed = $state(0);
    let recalled = false;

    $effect(() => {
        const want = missInput;
        const t = setTimeout(() => {
            missAllowed = want;
            if (recalled) rememberMiss(planId, want);
        }, 100);
        return () => clearTimeout(t);
    });

    const inCount = $derived(participants.filter((p) => inOf(p) === true).length);
    const unanswered = $derived(
        unansweredCounts
            ? Object.fromEntries(Object.entries(unansweredCounts).map(([date, n]) => [date, Array<string>(n).fill('')]))
            : unansweredByDate(participants, freeByDate)
    );

    const maxMiss = $derived(Math.max(0, inCount - 1));
    const missSaid = $derived(missInput === 0 ? 'nobody' : missInput === 1 ? '1 person' : `${missInput} people`);

    onMount(() => {
        missInput = missAllowed = recallMiss(planId, maxMiss);
        recalled = true;
    });
</script>

<div class="miss">
    {#if maxMiss > 0}
        <label for="miss">How many people are you willing to leave out? <strong aria-hidden="true">{missInput}</strong></label>
        <input id="miss" type="range" min="0" max={maxMiss} aria-valuetext={missSaid} bind:value={missInput} />
    {/if}
    <ClockNote zone={timeZone} what="The days and hours here" />
</div>

<CompareGrid
    {start}
    {end}
    {freeByDate}
    {inCount}
    unansweredByDate={unanswered}
    {allowedWeekdays}
    chosenDate={chosen?.date ?? null}
    today={readOnly ? null : todayIn(timeZone)}
    {missAllowed}
    {level}
    bind:selectedDate
/>

{#if !readOnly && names}
    <PickPanel
        {planId}
        {selectedDate}
        {missAllowed}
        {chosen}
        {freeByDate}
        unansweredByDate={unanswered}
        {participants}
        {inCount}
        {totalParticipants}
        {guest}
        {onsaved}
    />
{/if}
