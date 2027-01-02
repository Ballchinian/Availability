<script lang="ts">
    import type { CompareScreen } from '../site/types.js';
    import { inOf } from '../../../shared/coverage.js';
    import { todayIn } from '../calendar/zone.js';
    import PersonDialog from './PersonDialog.svelte';
    import AnswerBoard from './AnswerBoard.svelte';
    import Fold from '../ui/Fold.svelte';

    let { data, host, over, onmoved }: { data: CompareScreen; host: boolean; over: boolean; onmoved: () => Promise<void> } = $props();

    const viewable = $derived(
        new Set((data.seesDays ?? true) ? data.participants.filter((p) => inOf(p) === true).map((p) => p.userId) : [])
    );
    let viewing = $state<string | null>(null);
    const viewed = $derived(data.participants.find((p) => p.userId === viewing));
</script>

<Fold summary="Everyone's answers" isHeading>
    <AnswerBoard planId={data.plan.planId} participants={data.participants} {host} readOnly={over} {viewable} onview={(p) => (viewing = p.userId)} {onmoved} />
</Fold>

{#if viewed}
    <PersonDialog
        person={viewed}
        freeByDate={data.freeByDate}
        asked={{ start: data.plan.start, end: data.plan.end, allowedWeekdays: data.plan.allowedWeekdays }}
        today={todayIn(data.plan.timeZone)}
        onclose={() => (viewing = null)}
    />
{/if}
