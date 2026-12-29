import { describe, it, expect, vi } from 'vitest';
import { render } from 'svelte/server';
import App from '../src/App.svelte';

//The router reads window.location as it loads
const route = vi.hoisted(() => ({ location: '/', querystring: '' }));
vi.mock('svelte-spa-router', async () => ({
    default: (await import('../src/pages/NotFound.svelte')).default,
    router: route,
    push: async () => {}
}));

const page = (location = '/') => {
    route.location = location;
    return render(App).body;
};

const current = (body: string) => [...body.matchAll(/<a [^>]*aria-current="page"[^>]*>([^<]*)<\/a>/g)].map((m) => m[1]);

describe('the tabs', () => {
    it('marks the one for the page being looked at, and only that one', () => {
        expect(current(page('/'))).toEqual(['My plans']);
        expect(current(page('/availability'))).toEqual(['My calendar']);
        expect(current(page('/past'))).toEqual(['Past plans']);
    });

    it('marks none on a page that is not one of them', () => {
        expect(current(page('/plan/ab12cd34ef'))).toEqual([]);
    });
});
