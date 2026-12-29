export function measureBar(bar: HTMLElement) {
    const root = document.documentElement;
    const observer = new ResizeObserver(() => root.style.setProperty('--actionbar', `${bar.offsetHeight}px`));
    observer.observe(bar);
    return () => {
        observer.disconnect();
        root.style.removeProperty('--actionbar');
    };
}
