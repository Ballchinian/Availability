<script lang="ts">
    import type { HTMLInputAttributes } from 'svelte/elements';
    import { refocus } from '../site/focus.js';
    import type { Member } from '../site/types.js';

    let { label, members = [], selectedIds = $bindable([]), everyone = false, locked = [], lockedName = '', ...rest }: {
        label: string;
        members?: Member[];
        selectedIds?: string[];
        everyone?: boolean;
        locked?: string[];
        lockedName?: string;
    } & HTMLInputAttributes = $props();

    const SHOWN = 8;
    const uid = $props.id();
    let root = $state<HTMLDivElement>();
    let box = $state<HTMLInputElement>();
    let search = $state('');
    let open = $state(false);
    let showAll = $state(false);

    const picked = $derived(new Set(selectedIds));
    const chosen = $derived(
        members.filter((m) => picked.has(m.id)).sort((a, b) => Number(locked.includes(b.id)) - Number(locked.includes(a.id)))
    );
    const shown = $derived(showAll ? chosen : chosen.slice(0, SHOWN));
    const left = $derived.by(() => {
        const q = search.trim().toLowerCase();
        return members.filter((m) => !picked.has(m.id) && `${m.displayName}\n${m.username}`.toLowerCase().includes(q));
    });
    const allIn = $derived(chosen.length === members.length);

    function add(id: string) {
        selectedIds = [...selectedIds, id];
        search = '';
        refocus(() => box);
    }

    function remove(id: string) {
        selectedIds = selectedIds.filter((x) => x !== id);
        refocus(() => root?.querySelector<HTMLElement>('.chip') ?? box);
    }

    function toggleEveryone() {
        selectedIds = allIn ? [] : members.map((m) => m.id);
        open = false;
    }

    function keydown(e: KeyboardEvent) {
        if (e.key === 'Escape') open = false;
        if (e.key !== 'Enter') return;
        e.preventDefault();
        if (open && search.trim() && left.length) add(left[0].id);
    }
</script>

<div class="field ui-field picker" bind:this={root} onfocusout={(e) => { if (!root?.contains(e.relatedTarget as Node | null)) open = false; }}>
    <label class="ui-field-label" for="{uid}-search">{label}</label>
    <div class="box">
        {#each shown as m (m.id)}
            {#if locked.includes(m.id)}
                <span class="chip fixed">{m.displayName} <span class="muted small">{lockedName}</span></span>
            {:else}
                <button type="button" class="chip" aria-label="Remove {m.displayName}" onclick={() => remove(m.id)}>{m.displayName} <span aria-hidden="true">×</span></button>
            {/if}
        {/each}
        {#if chosen.length > shown.length}
            <button type="button" class="ui-button" data-variant="link" onclick={() => (showAll = true)}>and {chosen.length - shown.length} more</button>
        {/if}
        <input
            {...rest}
            id="{uid}-search"
            type="text"
            autocomplete="off"
            placeholder="Search names"
            bind:value={search}
            bind:this={box}
            onfocus={() => (open = true)}
            onclick={() => (open = true)}
            oninput={() => (open = true)}
            onkeydown={keydown}
        />
    </div>
    {#if open}
        <!--Safari gives a pressed button no focus, which would shut the list before the press lands-->
        <ul class="opts" onmousedown={(e) => e.preventDefault()} role="presentation">
            {#each left as m (m.id)}
                <li>
                    <button type="button" class="opt" onclick={() => add(m.id)}>
                        <img src={m.avatarUrl} alt="" width="26" height="26" loading="lazy" />{m.displayName}
                    </button>
                </li>
            {:else}
                <li class="muted">{search.trim() ? 'Nobody by that name.' : 'Everyone is picked.'}</li>
            {/each}
        </ul>
    {/if}
    <div class="count">
        <span role="status">{chosen.length} of {members.length} picked</span>
        {#if everyone}
            <button type="button" class="ui-button" data-variant="link" onclick={toggleEveryone}>
                {allIn ? 'Remove everyone' : 'Add everyone'}
            </button>
        {/if}
    </div>
</div>
