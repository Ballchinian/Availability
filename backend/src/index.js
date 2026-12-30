import { config, missingConfig, fatalConfig } from './config.js';
import { connectMongo, closeMongo, retryMongo } from './db/mongo.js';
import { client, startBot } from './bot/client.js';
import { startRepeats, stopRepeats } from './bot/repeat.js';
import { buildApp } from './api/server.js';

function stopOnSignal(server) {
    let stopping = false;
    const stop = async () => {
        if (stopping) return;
        stopping = true;
        console.log('\n[boot] shutting down');

        stopRepeats();
        await new Promise((resolve) => {
            server.close(resolve);
            //Idle keep-alive sockets hold the close open until they time out
            server.closeIdleConnections();
        });
        await client.destroy().catch((err) => console.error('[boot] discord client would not close:', err.message));
        await closeMongo();
        process.exit(0);
    };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
}

async function main() {
    const gaps = missingConfig();
    if (gaps.length) {
        console.warn('[boot] missing or default config:', gaps.join(', '));
    }

    const fatal = fatalConfig();
    if (fatal) {
        console.error('[boot] refusing to start:', fatal);
        process.exit(1);
    }

    try {
        await connectMongo();
    } catch (err) {
        console.error('[boot] mongo failed to connect:', err.message);
        retryMongo();
    }

    try {
        await startBot();
    } catch (err) {
        console.error('[boot] bot failed to log in:', err.message);
    }

    const app = buildApp();
    const server = app.listen(config.port, () => {
        console.log(`[boot] web server on ${config.baseUrl} (port ${config.port})`);
    });

    startRepeats();
    stopOnSignal(server);
}

main().catch((err) => {
    console.error('[boot] fatal:', err);
    process.exit(1);
});
