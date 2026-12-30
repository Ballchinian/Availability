<script lang="ts">
    import { onMount } from 'svelte';
    import { api, ApiError } from './api.js';
    import { loginHref } from './auth.svelte.js';

    let { planId, action, name = $bindable('') }: { planId: string; action: string; name?: string } = $props();

    let loading = $state(true);
    let missing = $state(false);

    onMount(async () => {
        try {
            name = (await api<{ name: string }>(`/plans/${planId}/name`)).name;
        } catch (err) {
            missing = err instanceof ApiError && err.status === 404;
        }
        loading = false;
    });
</script>

{#if loading}
    <p class="muted">Loading this plan...</p>
{:else if missing}
    <p class="status error">That plan does not exist.</p>
{:else}
    <p class="prompt">A plan on Discord to find a day that works for everyone.</p>
    <p><a class="discord-btn big" href={loginHref()}>Log in with Discord to {action}</a></p>
    <p class="muted small">Logging in shares your Discord ID, name and avatar with me, and nothing else.</p>
{/if}
