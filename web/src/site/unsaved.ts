import { onMount } from 'svelte';

//A hash link never fires beforeunload, so clicks on links are caught as well
export function guardUnsaved(dirty: () => boolean, ask = 'You have days marked that have not been saved. Leave without saving them?') {
    onMount(() => {
        const warn = (e: BeforeUnloadEvent) => {
            if (!dirty()) return;
            e.preventDefault();
            //Older browsers only ask when returnValue is set
            e.returnValue = '';
        };

        const catchLink = (e: MouseEvent) => {
            if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            const link = (e.target as Element | null)?.closest?.('a');
            const href = link?.getAttribute('href') || '';
            if (!href.startsWith('#') || href === location.hash) return;
            if (!dirty()) return;
            if (!confirm(ask)) e.preventDefault();
        };

        window.addEventListener('beforeunload', warn);
        document.addEventListener('click', catchLink, true);
        return () => {
            window.removeEventListener('beforeunload', warn);
            document.removeEventListener('click', catchLink, true);
        };
    });
}

export function selectionKey(selection: Record<string, number[]>) {
    return Object.keys(selection)
        .sort()
        .map((date) => `${date}:${[...selection[date]].sort((a, b) => a - b).join('.')}`)
        .join('|');
}
