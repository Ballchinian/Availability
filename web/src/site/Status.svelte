<script module lang="ts">
    export function invalidIf(on: boolean, errorId: string) {
        return on ? { 'aria-invalid': true, 'aria-describedby': errorId } : {};
    }
</script>

<script lang="ts">
    import type { Snippet } from 'svelte';

    //WCAG 4.1.3: mounted empty, since a live region that arrives with its text often goes unread
    let { msg = '', error = false, id = undefined, class: extra = '', children }: {
        msg?: string;
        error?: boolean;
        id?: string;
        class?: string;
        children?: Snippet;
    } = $props();

    let line: HTMLParagraphElement;

    export function focus() {
        line.focus();
    }
</script>

<p class={extra} class:error class:silent={!msg && !children} {id} tabindex="-1" bind:this={line}><span role="alert">{error ? msg : ''}</span><span role="status">{#if children}{@render children()}{:else if !error}{msg}{/if}</span></p>
