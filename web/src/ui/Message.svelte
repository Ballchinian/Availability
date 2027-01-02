<script lang="ts">
    import type { Snippet } from 'svelte';

    //WCAG 1.4.1: a coloured message needs a heading, so its colour is not the only sign of what it says
    type Props = { element?: HTMLElement; children?: Snippet } & ({ tone: 'good' | 'error'; heading: string } | { tone?: undefined; heading?: string });

    let { tone = undefined, heading = undefined, element = $bindable(), children }: Props = $props();
</script>

<div class="ui-message" data-tone={tone} bind:this={element}>
    {#if heading}<strong>{heading}</strong>{/if}
    {@render children?.()}
</div>
