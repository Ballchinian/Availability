<script lang="ts">
    import type { CompareScreen } from '../site/types.js';
    import { inOf } from '../../../shared/coverage.js';
    import { todayIn } from '../calendar/zone.js';
    import PersonDialog from './PersonDialog.svelte';
    import AnswerBoard, { owing } from './AnswerBoard.svelte';
    import AttendanceBoard from './AttendanceBoard.svelte';
    import RemindPanel from './RemindPanel.svelte';

    let { planId, data, host = true, over = false, onmoved }: {
        planId: string;
        data: CompareScreen;
        host?: boolean;
        over?: boolean;
        onmoved: () => Promise<void>;
    } = $props();

    const collecting = $derived(data.plan.status === 'collecting');
    const acting = $derived(host && !over);

    const waiting = $derived(owing(data.participants));

    const pendingVoters = $derived(
        data.plan.probeActive && data.plan.chosenDate
            ? data.participants.filter((p) => p.invited && !p.override && !p.vote && inOf(p) !== false)
            : []
    );

    const viewable = $derived(
        new Set((data.seesDays ?? true) ? data.participants.filter((p) => inOf(p) === true).map((p) => p.userId) : [])
    );
    let viewing = $state<string | null>(null);
    const viewed = $derived(data.participants.find((p) => p.userId === viewing));
</script>

<section class="group">
    <h2>{data.plan.chosenDate ? 'Where it stands' : 'Who has answered'}</h2>

    {#if data.plan.chosenDate}
        <AttendanceBoard {planId} participants={data.participants} chosenDate={data.plan.chosenDate} {host} readOnly={over} {onmoved} />

        {#if acting && pendingVoters.length}
            <RemindPanel {planId} waiting={pendingVoters} mode="vote" />
        {/if}
    {:else}
        <AnswerBoard {planId} participants={data.participants} {host} readOnly={over} {viewable} onview={(p) => (viewing = p.userId)} {onmoved} />

        {#if acting && collecting && waiting.length}
            <RemindPanel {planId} {waiting} />
        {/if}
    {/if}
</section>

{#if viewed}
    <PersonDialog
        person={viewed}
        freeByDate={data.freeByDate}
        asked={{ start: data.plan.start, end: data.plan.end, allowedWeekdays: data.plan.allowedWeekdays }}
        today={todayIn(data.plan.timeZone)}
        onclose={() => (viewing = null)}
    />
{/if}
