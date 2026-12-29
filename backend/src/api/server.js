import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { existsSync } from 'fs';
import { config } from '../config.js';
import { isMongoReady } from '../db/mongo.js';
import authRouter from './routes/auth.js';
import meRouter from './routes/me.js';
import guildsRouter from './routes/guilds.js';
import plansRouter from './routes/plans/index.js';
import availabilityRouter from './routes/availability.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

const webDist = join(__dirname, '..', '..', '..', 'web', 'dist');

export function buildApp() {
    const app = express();

    app.set('trust proxy', config.trustProxy);

    //Discord serves every avatar and server icon from its own CDN, which Helmet blocks by default
    app.use(
        helmet({
            contentSecurityPolicy: {
                directives: { 'img-src': ["'self'", 'data:', 'https://cdn.discordapp.com'] }
            }
        })
    );

    app.use(cors({ origin: config.corsOrigin, credentials: true }));
    app.use(express.json());
    app.use(cookieParser());

    app.get('/api/health', (req, res) => {
        res.json({ ok: true, mongo: isMongoReady() });
    });

    app.use('/api/auth', authRouter);
    app.use('/api/me', meRouter);
    app.use('/api/guilds', guildsRouter);
    app.use('/api/plans', plansRouter);
    app.use('/api/availability', availabilityRouter);

    if (existsSync(webDist)) {
        app.use(express.static(webDist));

        app.get(/^(?!\/api\/).*/, (req, res) => {
            res.sendFile(join(webDist, 'index.html'));
        });
    } else {
        app.get('/', (req, res) => {
            res.type('text').send('api is up. build the web app (cd web && npm run build) to serve the site here.');
        });
    }

    app.use('/api', (req, res) => {
        res.status(404).json({ error: 'No such endpoint.' });
    });

    //Express knows an error handler by its four arguments
    app.use((err, req, res, next) => {
        console.error(`[api] ${req.method} ${req.originalUrl} threw:`, err);
        if (res.headersSent) return next(err);
        res.status(err.status || 500).json({ error: 'Something went wrong at our end. Try that again in a moment.' });
    });

    return app;
}
