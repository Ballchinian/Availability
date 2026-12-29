import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export default defineConfig({
    plugins: [svelte()],
    server: {
        port: 5173,
        proxy: {
            '/api': 'http://localhost:3000'
        },
        //The dev server only serves its own root, so without this importing shared/ is a 403
        fs: {
            allow: ['..']
        }
    },
    test: {
        //Vitest empties any stylesheet not named here, even with ?raw
        css: { include: [/app\.css/, /styles\/.+\.css/] }
    }
});
