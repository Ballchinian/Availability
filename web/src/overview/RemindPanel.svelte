<script lang="ts">
    import { api } from '../site/api.js';
    import type { Participant } from '../site/types.js';
    import Status from '../site/Status.svelte';
    import { Panel } from './panel.svelte.js';

    let { planId, waiting = [], mode = 'availability' }: {
        planId: string;
        waiting?: Participant[];
        mode?: 'availability' | 'vote';
    } = $props();

    const panel = new Panel();

    const chasingVotes = $derived(mode === 'vote');

    async function remind() {
        await panel.run(async () => {
            const res = await api<{ pinged: number }>(`/plans/${planId}/remind`, { method: 'POST' });
            if (res.pinged) return `Nudged ${res.pinged} ${res.pinged === 1 ? 'person' : 'people'}.`;
            return chasingVotes ? 'Everyone has already answered.' : 'Everyone has already filled theirs in.';
        });
    }
</script>

<div class="waiting">
    <button class="ghost" onclick={remind} disabled={panel.busy}>
        {#if panel.busy}Nudging...{:else}Nudge the {waiting.length} still to answer{/if}
    </button>
</div>
<Status class="status small" msg={panel.msg} error={panel.failed} />
