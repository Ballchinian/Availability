<script lang="ts">
    import { listNames } from '../site/format.js';
    import type { Member } from '../site/types.js';
    import MemberPicker from './MemberPicker.svelte';

    /*
        Who runs the plan besides whoever is filling the form in. Folded, since most plans are
        run by whoever made them and nobody else, and the label says who while it is shut.
    */
    let { members, hostIds = $bindable([]), open = $bindable(false), locked = [] }: {
        members: Member[];
        hostIds?: string[];
        open?: boolean;
        //Anyone who cannot be taken off
        locked?: string[];
    } = $props();

    const names = $derived(listNames(members.filter((m) => hostIds.includes(m.id)).map((m) => m.displayName)));
</script>

<details class="field fold" bind:open>
    <summary class="group-label">
        Who else runs it?
        {#if !open && names}<span class="picked">{names}</span>{/if}
    </summary>
    <p class="muted small">They can change the plan and call it off, whether or not they are coming.</p>
    <MemberPicker
        {members}
        bind:selectedIds={hostIds}
        chosenHead="Running it with you"
        addName={(name) => `Have ${name} run it too`}
        removeName={(name) => `Stop ${name} running it`}
        bulk={false}
        {locked}
        lockedName="made the plan"
    />
</details>
