import { defineConfig } from 'vitest/config';

//Vitest sets BASE_URL to "/", and Discord refuses a link button without a whole address
export default defineConfig({
    test: {
        env: { BASE_URL: 'http://localhost:3000' }
    }
});
