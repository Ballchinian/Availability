<script lang="ts">
    import { onMount } from 'svelte';
    import { repeatSeries } from '../calendar/calendar.js';
    import RepeatDates from '../calendar/RepeatDates.svelte';
    import { refocus } from '../site/focus.js';
    import type { CreatedPlan } from '../site/types.js';
    import type { PlanDraft } from './draft.svelte.js';

    //What stands in for the create form once the plan is made
    let { result, draft, onanother }: {
        result: CreatedPlan;
        draft: PlanDraft;
        onanother: () => void;
    } = $props();

    let box: HTMLElement;
    let copied = $state(false);

    const people = $derived(`${result.invited} ${result.invited === 1 ? 'person' : 'people'}`);
    const series = $derived(
        draft.date && draft.repeatWeeks
            ? repeatSeries({
                  repeatWeeks: draft.repeatWeeks,
                  dateRange: { start: draft.date, end: draft.date },
                  chosenDate: draft.date,
                  chosenTime: draft.time || null
              })
            : []
    );

    //The button that made the plan has gone with the form
    onMount(() => void refocus(() => box));

    async function copyLink() {
        try {
            await navigator.clipboard.writeText(result.url);
            copied = true;
            setTimeout(() => (copied = false), 2000);
        } catch {
            //Blocked, or an old browser. The link is written out next to the button either way.
        }
    }
</script>

<div class="result" bind:this={box}>
    {#if result.set}
        <p>Done. <strong>{draft.name}</strong> is set. I opened a thread for the {people} you picked and DM'd them a yes/no so you know who is coming.</p>
        {#if draft.date}<RepeatDates first={draft.date} shapes={series} />{/if}
    {:else}
        <p>Done. I opened a thread for <strong>{draft.name}</strong> and pinged the {people} you picked and DM'd them.</p>
    {/if}
    {#if result.dropped > 0}
        <p class="status">{result.dropped} {result.dropped === 1 ? 'person was' : 'people were'} no longer in the server, so I left them out.</p>
    {/if}
    <p class="muted">{result.set ? 'Plan link:' : 'Their availability link:'}</p>
    <div class="link-row">
        <a class="plan-link" href={result.url}>{result.url}</a>
        <button class="ghost" onclick={copyLink}>{copied ? 'Copied' : 'Copy'}</button>
    </div>

    <p class="ways">
        <a href="#/plan/{result.planId}/overview">{result.set ? 'See who is coming' : 'Open the overview'}</a>
        <button class="link-btn" onclick={onanother}>Start another plan</button>
    </p>
</div>
