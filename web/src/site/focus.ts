import { tick } from 'svelte';

export async function refocus(find: () => HTMLElement | null | undefined) {
    await tick();
    const at = document.activeElement;
    //Chrome holds focus on a disabled control until the next frame, then drops it
    if (at && at !== document.body && at.isConnected && !at.matches(':disabled')) return;
    const el = find();
    if (!el) return;
    if (el.tabIndex < 0 && !el.hasAttribute('tabindex')) el.tabIndex = -1;
    el.focus();
}
