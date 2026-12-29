export const bare = (html: string) => html.replace(/<!--[^>]*-->/g, '');
export const buttons = (body: string) => (body.match(/<button/g) || []).length;
export const stops = (body: string) =>
    [...body.matchAll(/<button class="c?day[^"]*"[^>]*>/g)].filter((m) => m[0].includes('tabindex="0"')).map((m) => m[0].slice(0, m[0].indexOf('"', m[0].indexOf('aria-label="') + 12) + 1));
export const silent = /<p class="[^"]*silent"[^>]*><span role="alert"><\/span><span role="status"><\/span><\/p>/;
