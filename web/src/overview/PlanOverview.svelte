<script module lang="ts">
    import { datesPassed } from '../../../shared/coverage.js';
    import type { PlanShape } from '../calendar/calendar.js';
    import { describeRepeat, formatDate, formatTime } from '../site/format.js';
    import type { ComparePlan } from '../site/types.js';

    export function planState(plan: ComparePlan, today: string): string {
        const when = plan.chosenDate ? `${formatDate(plan.chosenDate)}${plan.chosenTime ? ` at ${formatTime(plan.chosenTime)}` : ''}` : '';
        if (plan.status === 'cancelled') return when ? `Called off. It was set for ${when}` : 'Called off';
        if (!plan.start || !plan.end) return "Seeing who's interested";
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
    import { repeatSeries } from '../calendar/calendar.js';
    import { listNames } from '../site/format.js';
    import type { CompareScreen, LeftPlan } from '../site/types.js';
    import { inOf } from '../../../shared/coverage.js';
    import { todayIn } from '../calendar/zone.js';
    import { refocus } from '../site/focus.js';
    import ClockNote from '../calendar/ClockNote.svelte';
    import RepeatDates from '../calendar/RepeatDates.svelte';
    import { owing } from './AnswerBoard.svelte';
    import Answers from './Answers.svelte';
    import AttendanceBoard from './AttendanceBoard.svelte';
    import CancelPanel from './CancelPanel.svelte';
    import Days from './Days.svelte';
    import Interest from './Interest.svelte';
    import HistoryPanel from './HistoryPanel.svelte';
    import RemindPanel from './RemindPanel.svelte';
    import RepairPanel from './RepairPanel.svelte';
    import TakeOn from './TakeOn.svelte';
    import YourAnswer from './YourAnswer.svelte';
    import Message from '../ui/Message.svelte';
    import Fold from '../ui/Fold.svelte';

    let { planId, data, onrefresh, onleft = () => {} }: {
        planId: string;
        data: CompareScreen;
        onrefresh: () => Promise<void>;
        onleft?: (heard: LeftPlan) => void;
    } = $props();

    const plan = $derived(data.plan);
    const host = $derived((data.role ?? 'host') === 'host');
    const today = $derived(todayIn(plan.timeZone));
    const over = $derived(plan.status === 'cancelled' || Boolean(plan.chosenDate && plan.chosenDate < today));
    const asking = $derived(plan.status === 'interest');
    const passed = $derived(plan.status === 'collecting' && datesPassed(plan, today));
    const finding = $derived(plan.status === 'collecting' && !passed);

    const waiting = $derived(owing(data.participants));
    const noVote = $derived(plan.probeActive && data.participants.some((p) => p.invited && !p.override && !p.vote && inOf(p) !== false));

    const series = $derived(
        plan.repeatWeeks
            ? repeatSeries({ repeatWeeks: plan.repeatWeeks, dateRange: { start: plan.start, end: plan.end }, chosenDate: plan.chosenDate, chosenTime: plan.chosenTime })
            : []
    );

    let stateLine = $state<HTMLElement>();

    async function changed() {
        await onrefresh();
        refocus(() => stateLine);
    }
</script>

{#if plan.chosenDate && !over}
    <Message tone="good" heading={planState(plan, today)} bind:element={stateLine}>
        {#if plan.chosenTime}<ClockNote zone={plan.timeZone} date={plan.chosenDate} time={plan.chosenTime} />{/if}
        {#if plan.chosenNote}<p>{plan.chosenNote}</p>{/if}
    </Message>
{:else}
    <p class="ui-quiet-text" bind:this={stateLine}>
        {finding ? `${data.participants.length - waiting.length} of ${data.participants.length} have answered` : planState(plan, today)}
    </p>
    {#if plan.chosenNote}<p class="ui-quiet-text">{plan.chosenNote}</p>{/if}
{/if}
{#if plan.description}<p>{plan.description}</p>{/if}

{#if data.hosts?.length === 0}
    <p class="ui-quiet-text">Nobody who runs this is still in the server.</p>
{/if}
{#if data.canTakeOn && !over}
    <TakeOn {planId} ontaken={changed} />
{/if}

{#if passed && host}
    <p class="ways"><a href="#/plan/{planId}/edit">Ask about new dates</a></p>
{/if}

{#if asking}<Interest {planId} {data} {host} onanswered={onrefresh} />{/if}

{#if finding}
    <Days {data} {host} onsaved={changed} />

    {#if waiting.length}
        <section>
            <h2>Still to answer</h2>
            <p>{listNames(waiting.map((p) => p.displayName))}</p>
            {#if host}<RemindPanel {planId} />{/if}
        </section>
    {/if}
    {#if data.youAreIn || data.canJoin}
        <p class="ways"><a href="#/plan/{planId}">{data.canJoin ? 'Fill in your dates' : 'Fill in your own dates'}</a></p>
    {/if}
{/if}

{#if plan.chosenDate}
    {#if (data.you || data.canJoin) && !over}
        <YourAnswer
            {planId}
            vote={data.you?.vote}
            invited={data.you?.invited}
            joining={data.canJoin}
            repeats={Boolean(plan.repeatWeeks)}
            onanswered={onrefresh}
            {onleft}
        />
    {/if}
    <section>
        <h2>Who's coming</h2>
        <AttendanceBoard {planId} participants={data.participants} chosenDate={plan.chosenDate} {host} readOnly={over} onmoved={onrefresh} />
        {#if host && !over && noVote}<RemindPanel {planId} />{/if}
    </section>
{/if}

<Fold summary="More">
    {#if data.hosts?.length}<p class="ui-quiet-text">Run by {listNames(data.hosts)}{plan.guildName ? ` in ${plan.guildName}` : ''}.</p>{/if}
    {#if plan.repeatedFrom}
        <p class="ui-quiet-text">This came round from <a href="#/plan/{plan.repeatedFrom}/overview">the one before it</a>.</p>
    {/if}
    {#if plan.repeatedInto}
        <p class="ui-quiet-text">This one has come round again. <a href="#/plan/{plan.repeatedInto}/overview">Open the one after it</a>.</p>
    {/if}
    <p class="ways">
        {#if host && !over && !asking}<a href="#/plan/{planId}/edit">Edit plan</a>{/if}
        {#if data.isPlanner ?? true}<a href="#/g/{plan.guildId}?like={planId}">Plan another like this</a>{/if}
        {#if plan.threadUrl}<a href={plan.threadUrl} target="_blank" rel="noopener">Open the thread in Discord</a>{/if}
    </p>

    {#if plan.repeatWeeks && !over}
        <section class="group">
            <h2>Comes round again</h2>
            <p class="ui-quiet-text">{repeatLine(plan, series)}</p>
            {#if plan.chosenDate && series.length}<RepeatDates first={plan.chosenDate} shapes={series} />{/if}
        </section>
    {/if}
    {#if plan.start && !plan.chosenDate}<Answers {data} {host} {over} onmoved={onrefresh} />{/if}
    <HistoryPanel history={data.history} />

    {#if host}
        <section class="group">
            {#if !over}
                <RepairPanel {planId} />
                <CancelPanel {planId} repeats={Boolean(plan.repeatWeeks)} oncancelled={changed} />
            {/if}
            <p class="ui-quiet-text">Deleting its thread in Discord deletes the plan too.</p>
        </section>
    {/if}
</Fold>
