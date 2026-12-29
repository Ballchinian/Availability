/*
    Reading what a component draws. `render` from svelte/server takes one to a string with
    no DOM and no new dependency, which is as close as this suite gets to looking at a
    screen. Not the routes themselves, which want auth and the api behind them.
*/

//Svelte's markers for where a block starts and ends, which say nothing about what shows
export const bare = (html: string) => html.replace(/<!--[^>]*-->/g, '');
//Every day that can be picked or marked is a button, and a day that is out is a span
export const buttons = (body: string) => (body.match(/<button/g) || []).length;
//The days in the tab order, each as far as its name
export const stops = (body: string) =>
    [...body.matchAll(/<button class="c?day[^"]*"[^>]*>/g)].filter((m) => m[0].includes('tabindex="0"')).map((m) => m[0].slice(0, m[0].indexOf('"', m[0].indexOf('aria-label="') + 12) + 1));
//A status line with nothing to say: both regions there and both empty
export const silent = /<p class="[^"]*silent"[^>]*><span role="alert"><\/span><span role="status"><\/span><\/p>/;
