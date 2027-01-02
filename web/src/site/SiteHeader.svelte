<script lang="ts">
    import { onMount } from 'svelte';
    import { router } from 'svelte-spa-router';
    import { loadMe } from './auth.svelte.js';
    import UserBadge from './UserBadge.svelte';

    //Old DMs link to /availability
    const tabs = [
        { path: '/', label: 'My plans' },
        { path: '/availability', label: 'My calendar' },
        { path: '/past', label: 'Past plans' }
    ];

    onMount(loadMe);

    //The router reads a hash without a slash as home
    function skip(event: MouseEvent) {
        event.preventDefault();
        document.getElementById('content')?.focus();
    }
</script>

<header class="site-head">
    <a class="ui-skip-link" href="#content" onclick={skip}>Skip to content</a>
    <span class="brand">Availability</span>
    <nav class="tabs">
        {#each tabs as tab (tab.path)}
            <a href="#{tab.path}" class="ui-button" data-size="small" data-variant={router.location === tab.path ? 'secondary' : 'quiet'} aria-current={router.location === tab.path ? 'page' : undefined}>{tab.label}</a>
        {/each}
    </nav>
    <UserBadge />
</header>
