<script lang="ts">
    import type { Snippet } from 'svelte';

    let { summary, isHeading = false, open = $bindable(false), children }: {
        summary: string;
        isHeading?: boolean;
        open?: boolean;
        children: Snippet;
    } = $props();
</script>

<details class="ui-fold" bind:open>
    <summary class="ui-fold-summary">{#if isHeading}<h2>{summary}</h2>{:else}{summary}{/if}</summary>
    <div class="ui-fold-content">{@render children()}</div>
</details>
