<script lang="ts">
    import type { PlanLink } from '../site/types.js';

    let { plans }: { plans: PlanLink[] } = $props();

    const gap = (i: number) => (i < plans.length - 2 ? ', ' : i === plans.length - 2 ? ' and ' : '');
</script>

{#each plans as p, i (p.planId)}<a href="#/plan/{p.planId}">{p.name}</a>{gap(i)}{/each}
