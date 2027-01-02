<script lang="ts">
    import { onMount } from 'svelte';
    import { api, ApiError } from './api.js';
    import { loginHref } from './auth.svelte.js';
    import Message from '../ui/Message.svelte';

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
    <p class="ui-quiet-text">Loading this plan...</p>
{:else if missing}
    <p class="ui-form-error">That plan does not exist.</p>
{:else}
    <Message>A plan on Discord to find a day that works for everyone.</Message>
    <p><a class="ui-button" href={loginHref()}>Log in with Discord to {action}</a></p>
    <p class="ui-quiet-text">Logging in shares your Discord ID, name and avatar with me, and nothing else.</p>
{/if}
