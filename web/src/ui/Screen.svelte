<script lang="ts">
    import type { Snippet } from 'svelte';

    let { width = undefined, children }: { width?: 'slim' | 'legal'; children: Snippet } = $props();
</script>

<!--A sticky bar can't stick inside a grid as tall as itself, so the card's grid gets one child-->
<section class={['ui-card', width]}>
    <div class="screen">{@render children()}</div>
</section>
