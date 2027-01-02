import { Router } from 'express';
import { requireUser } from '../../../lib/session.js';
import { getPlan } from '../../../db/plans/index.js';
import { ipLimit } from '../../../lib/iplimit.js';
import { answerRoutes } from './answers.js';
import { overviewRoutes } from './overview.js';
import { runningRoutes } from './running.js';
import { editRoutes } from './edit.js';
import { interestRoutes } from './interest.js';

const router = Router();

const limitName = ipLimit({
    limit: 120,
    windowMs: 10 * 60 * 1000,
    message: 'That is a lot of plan links from one place. Give it ten minutes and try again.'
});

router.get('/:id/name', limitName, async (req, res) => {
    const plan = await getPlan(req.params.id);
    if (!plan) return res.status(404).json({ error: 'That plan does not exist.' });
    res.json({ name: plan.name });
});

//Express runs a param callback before a route's own middleware, so the login check sits on the router
router.use(requireUser);

router.param('planId', async (req, res, next, planId) => {
    const plan = await getPlan(planId);
    if (!plan) return res.status(404).json({ error: 'That plan does not exist.' });
    req.plan = plan;
    next();
});

answerRoutes(router);
overviewRoutes(router);
runningRoutes(router);
editRoutes(router);
interestRoutes(router);

export default router;
