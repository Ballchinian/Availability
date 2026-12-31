<script lang="ts">
    import type { Snippet } from 'svelte';

    //Discord's developer portal links to these at #/terms and #/privacy

    let { title, children }: { title: string; children: Snippet } = $props();

    const CONTACT_EMAIL = 'ethantnewiss@gmail.com';
    const LAST_UPDATED = '31 December 2026';
</script>

<svelte:head><title>{title}</title></svelte:head>

<section class="screen legal">
    <h1>{title}</h1>
    <p class="muted last-updated">Last updated: {LAST_UPDATED}</p>

    {@render children()}

    <p class="muted foot">
        Questions? Contact <a href="mailto:{CONTACT_EMAIL}">{CONTACT_EMAIL}</a>. See also the
        <a href="#/terms">Terms of Service</a> and <a href="#/privacy">Privacy Policy</a>.
    </p>
</section>
