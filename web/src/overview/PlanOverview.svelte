<script module lang="ts">
    import { datesPassed } from '../../../shared/coverage.js';
    import type { PlanShape } from '../calendar/calendar.js';
    import { describeRepeat, formatDate, formatTime } from '../site/format.js';
    import type { ComparePlan } from '../site/types.js';

    export function planState(plan: ComparePlan, today: string): string {
        const when = plan.chosenDate ? `${formatDate(plan.chosenDate)}${plan.chosenTime ? ` at ${formatTime(plan.chosenTime)}` : ''}` : '';
        if (plan.status === 'cancelled') return when ? `Called off. It was set for ${when}` : 'Called off';
        if (!when) return datesPassed(plan, today) ? 'The dates it asked about have passed' : `Finding a day, ${formatDate(plan.start)} to ${formatDate(plan.end)}`;
        return plan.chosenDate! < today ? `Was on ${when}` : `Set for ${when}`;
    }

    export function repeatLine(plan: ComparePlan, series: PlanShape[]): string {
        const every = describeRepeat(plan.repeatWeeks);
        const how = `${every.charAt(0).toUpperCase()}${every.slice(1)}${plan.repeatBy ? `, set by ${plan.repeatBy}` : ''}`;
        if (!plan.chosenDate) return `${how}, once it has a day.`;
        if (!series.length) return `${how}. Nothing follows this one, since the next would land past the two years anything here reaches.`;
        return `${how}. Next one ${formatDate(series[0].chosen.date)}, made once this day has been.`;
    }
</script>

<script lang="ts">
    import { untrack } from 'svelte';
    import { repeatSeries } from '../calendar/calendar.js';
    import { listNames } from '../site/format.js';
    import type { CompareScreen, LeftPlan } from '../site/types.js';
    import { todayIn } from '../calendar/zone.js';
    import { refocus } from '../site/focus.js';
    import ClockNote from '../calendar/ClockNote.svelte';
    import CancelPanel from './CancelPanel.svelte';
    import DayCompare from './DayCompare.svelte';
    import HistoryPanel from './HistoryPanel.svelte';
    import RepeatDates from '../calendar/RepeatDates.svelte';
    import RepairPanel from './RepairPanel.svelte';
    import Standing from './Standing.svelte';
    import TakeOn from './TakeOn.svelte';
    import YourAnswer from './YourAnswer.svelte';

    let { planId, data, onrefresh, onleft = () => {} }: {
        planId: string;
        data: CompareScreen;
        onrefresh: () => Promise<void>;
        onleft?: (heard: LeftPlan) => void;
    } = $props();

    const host = $derived((data.role ?? 'host') === 'host');
    const today = $derived(todayIn(data.plan.timeZone));
    const cancelled = $derived(data.plan.status === 'cancelled');
    const over = $derived(cancelled || Boolean(data.plan.chosenDate && data.plan.chosenDate < today));
    const collecting = $derived(data.plan.status === 'collecting');
    const passed = $derived(collecting && datesPassed(data.plan, today));

    const series = $derived(
        data.plan.repeatWeeks
            ? repeatSeries({ repeatWeeks: data.plan.repeatWeeks, dateRange: { start: data.plan.start, end: data.plan.end }, chosenDate: data.plan.chosenDate, chosenTime: data.plan.chosenTime })
            : []
    );

    const chosen = $derived(
        data.plan.chosenDate ? { date: data.plan.chosenDate, time: data.plan.chosenTime || '', note: data.plan.chosenNote || '' } : null
    );

    let selectedDate = $state<string | null>(
        untrack(() => (data.plan.chosenDate && data.plan.chosenDate >= todayIn(data.plan.timeZone) ? data.plan.chosenDate : null))
    );

    let stateLine = $state<HTMLElement>();
    let runLine = $state<HTMLElement>();

    async function changed() {
        await onrefresh();
        refocus(() => stateLine);
    }

    async function taken() {
        await onrefresh();
        refocus(() => runLine);
    }
</script>

{#snippet state()}
    {planState(data.plan, today)}{data.plan.guildName ? ` · ${data.plan.guildName}` : ''}
{/snippet}

{#if chosen && !over}
    <div class="prompt good" bind:this={stateLine}>
        <p>{@render state()}</p>
        {#if chosen.time}<ClockNote zone={data.plan.timeZone} date={chosen.date} time={chosen.time} />{/if}
        {#if chosen.note}<p>{chosen.note}</p>{/if}
    </div>
{:else}
    <p class="muted" bind:this={stateLine}>{@render state()}</p>
    {#if chosen?.note}<p class="muted small">{chosen.note}</p>{/if}
{/if}
{#if data.plan.description}
    <p class="muted small">{data.plan.description}</p>
{/if}

{#if data.hosts}
    <p class="muted small" bind:this={runLine}>
        {data.hosts.length ? `Run by ${listNames(data.hosts)}.` : 'Nobody who runs this is still in the server.'}
    </p>
{/if}
{#if data.canTakeOn && !over}
    <TakeOn {planId} ontaken={taken} />
{/if}
{#if data.plan.repeatedFrom}
    <p class="muted small">This came round from <a href="#/plan/{data.plan.repeatedFrom}/overview">the one before it</a>.</p>
{/if}
{#if data.plan.repeatedInto}
    <p class="muted small">This one has come round again. <a href="#/plan/{data.plan.repeatedInto}/overview">Open the one after it</a>.</p>
{/if}

<p class="ways">
    {#if data.plan.threadUrl}
        <a href={data.plan.threadUrl} target="_blank" rel="noopener">Open the thread in Discord</a>
    {/if}
    {#if data.youAreIn && collecting && !passed}
        <a href="#/plan/{planId}">Fill in your own dates</a>
    {/if}
    {#if data.isPlanner ?? true}
        <a href="#/g/{data.plan.guildId}?like={planId}">Plan another like this</a>
    {/if}
</p>

{#if host && over}
    <p class="muted small">Deleting its thread in Discord clears it for good.</p>
{/if}

{#if data.you && chosen && !over}
    <YourAnswer
        {planId}
        vote={data.you.vote}
        invited={data.you.invited}
        repeats={Boolean(data.plan.repeatWeeks)}
        onanswered={onrefresh}
        {onleft}
    />
{/if}

<Standing {planId} {data} {host} {over} onmoved={onrefresh} />

{#if !chosen || cancelled}
    <section class="group">
        <h2>Everyone's days</h2>

        {#if data.confirmedCount > 0 || !cancelled}
            <DayCompare
                {planId}
                start={data.plan.start}
                end={data.plan.end}
                allowedWeekdays={data.plan.allowedWeekdays}
                freeByDate={data.freeByDate}
                participants={data.participants}
                totalParticipants={data.totalParticipants}
                timeZone={data.plan.timeZone}
                readOnly={over}
                guest={!host}
                names={data.seesDays ?? true}
                unansweredCounts={data.unansweredCounts ?? null}
                {chosen}
                bind:selectedDate
                onsaved={changed}
            />
        {:else}
            <p class="muted">Nobody had filled their dates in before this was called off, so there is nothing to look back at.</p>
        {/if}
    </section>
{/if}

{#if data.plan.repeatWeeks && !over}
    <section class="group">
        <h2>Comes round again</h2>
        <p class="muted small">{repeatLine(data.plan, series)}</p>
        {#if chosen && series.length}<RepeatDates first={chosen.date} shapes={series} />{/if}
    </section>
{/if}

{#if host && !over}
    <p class="edit-plan"><a class="ghost" href="#/plan/{planId}/edit">Edit plan</a></p>
{/if}

<HistoryPanel history={data.history} />

{#if host && !over}
    <section class="group">
        <h2>End this plan</h2>
        <CancelPanel {planId} repeats={Boolean(data.plan.repeatWeeks)} oncancelled={changed} />
    </section>
    <RepairPanel {planId} />
{/if}
