<script lang="ts">
    import { describeEvent, hasActor, timeAgo } from './history.js';
    import type { PlanEvent } from '../site/types.js';
    import Fold from '../ui/Fold.svelte';

    let { history = [] }: { history?: PlanEvent[] } = $props();

    const latestFirst = $derived([...history].reverse());
</script>

{#if history.length}
    <Fold summary="What has happened" isHeading>
        <ol class="history">
            {#each latestFirst as event (event.at + event.type + event.by)}
                <li>
                    {#if hasActor(event)}<span class="who">{event.byName || 'Someone'}</span>{/if}
                    {describeEvent(event)}
                    <time datetime={event.at} title={new Date(event.at).toLocaleString()}>{timeAgo(event.at)}</time>
                </li>
            {/each}
        </ol>
    </Fold>
{/if}
