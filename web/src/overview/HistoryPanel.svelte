<script lang="ts">
    import { describeEvent, hasActor, timeAgo } from './history.js';
    import type { PlanEvent } from '../site/types.js';

    let { history = [] }: { history?: PlanEvent[] } = $props();

    const latestFirst = $derived([...history].reverse());
</script>

{#if history.length}
    <details class="group history">
        <summary><h2>What has happened</h2></summary>
        <ol>
            {#each latestFirst as event (event.at + event.type + event.by)}
                <li>
                    {#if hasActor(event)}<span class="who">{event.byName || 'Someone'}</span>{/if}
                    {describeEvent(event)}
                    <time datetime={event.at} title={new Date(event.at).toLocaleString()}>{timeAgo(event.at)}</time>
                </li>
            {/each}
        </ol>
    </details>
{/if}
