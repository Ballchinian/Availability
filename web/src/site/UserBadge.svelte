<script lang="ts">
    import { auth, loginHref, logout } from './auth.svelte.js';
</script>

{#if !auth.loaded}
    <span class="muted">Checking...</span>
{:else if auth.user}
    <span class="user-badge">
        <img src={auth.user.avatar} alt="" width="28" height="28" />
        <span>{auth.user.displayName}</span>
        <button class="ui-button" data-variant="link" onclick={logout}>Log out</button>
    </span>
{:else}
    <a class="ui-button" data-size="small" href={loginHref()}>Log in with Discord</a>
{/if}
