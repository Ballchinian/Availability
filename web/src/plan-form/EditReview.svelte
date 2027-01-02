<script lang="ts">
    import { onMount } from 'svelte';
    import { discordBlocks, quietLine, reviewLine, saveLabel, someNames, type Part } from './review.js';
    import type { EditPreview } from '../site/types.js';
    import Status from '../site/Status.svelte';

    let { review, busy = '', error = '', onsave, onback }: {
        review: EditPreview;
        busy?: '' | 'loud' | 'quiet';
        error?: string;
        onsave: (quiet: boolean) => void;
        onback: () => void;
    } = $props();

    let heading = $state<HTMLElement>();
    const uid = $props.id();
    onMount(() => heading?.focus());

    const post = $derived(review.messages.find((m) => m.kind === 'post'));
    const card = $derived(review.messages.find((m) => m.kind === 'card'));
    const others = $derived(review.messages.filter((m) => m.kind !== 'post' && m.kind !== 'card'));
    const namesOf = (to: 'thread' | string[]) => (Array.isArray(to) ? to : []);

    const where = $derived.by(() => {
        const dm = card ? `on top of the DM to ${someNames(namesOf(card.to))}` : '';
        if (post && dm) return `In the thread, and ${dm}:`;
        return post ? 'In the thread:' : `${dm.charAt(0).toUpperCase()}${dm.slice(1)}:`;
    });
</script>

{#snippet parts(line: Part[])}{#each line as part, i (i)}{#if part.bold}<strong>{part.text}</strong>{:else}{part.text}{/if}{/each}{/snippet}

{#snippet said(text: string)}
    <div class="said">
        {#each discordBlocks(text) as block, i (i)}
            {#if 'list' in block}
                <ul>
                    {#each block.list as item, j (j)}<li>{@render parts(item)}</li>{/each}
                </ul>
            {:else}
                <p>{@render parts(block.line)}</p>
            {/if}
        {/each}
    </div>
{/snippet}

<section class="review">
    <h2 tabindex="-1" bind:this={heading}>What this changes</h2>
    <ul class="changes">
        {#each review.changes as change, i (i)}
            <li>{reviewLine(change, review)}</li>
        {/each}
    </ul>

    {#if review.messages.length}
        <h3>What goes out</h3>
        {#if post || card}
            <p class="ui-quiet-text">{where}</p>
            {@render said(post?.text ?? card?.text ?? '')}
        {/if}
        {#each others as m (m.kind)}
            {#if m.kind === 'invite'}
                <p class="ui-quiet-text">{someNames(namesOf(m.to))} {namesOf(m.to).length === 1 ? 'gets' : 'get'} the invitation.</p>
            {:else}
                <p class="ui-quiet-text">To {someNames(namesOf(m.to))}:</p>
                {@render said(m.text)}
            {/if}
        {/each}
    {/if}

    <Status class="status" msg={error} error />

    <div class="ui-button-row">
        <button class="ui-button" onclick={() => onsave(false)} disabled={Boolean(busy)}>
            {busy === 'loud' ? 'Saving...' : saveLabel(review.changes)}
        </button>
        <button class="ui-button" data-variant="secondary" data-size="small" onclick={() => onsave(true)} disabled={Boolean(busy)} aria-describedby="{uid}-quiet">
            {busy === 'quiet' ? 'Saving...' : 'Save quietly'}
        </button>
        <button class="ui-button" data-variant="link" onclick={onback} disabled={Boolean(busy)}>Back to editing</button>
    </div>
    <p class="ui-quiet-text" id="{uid}-quiet">{quietLine(review)}</p>
</section>
