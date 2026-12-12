import express from 'express';
import cors from 'cors';
import projectRoutes from './routes/projects.js';
import { installer as proposalRoutes, publicRoutes as publicProposalRoutes } from './routes/proposals.js';
import { errorHandler } from './middleware/index.js';

/**
 * The Express app, without `listen` — `index.ts` starts it, and tests import
 * it without opening a port.
 */
const app = express();

// Middleware
app.use(cors({ origin: 'http://localhost:5173' }));
// 022 — proposals parse their own bodies, ahead of the 10 MB parser below:
// body-parser skips a body that is already parsed, so a tighter limit mounted
// after it would never run. A share is capped at 3 MB; a client's answer at 8 KB.
app.use('/api/proposals', express.json({ limit: '8kb' }), publicProposalRoutes);
app.use('/api/projects/:id/proposals', express.json({ limit: '3mb' }), proposalRoutes);
app.use(express.json({ limit: '10mb' }));

// Routes
app.use('/api/projects', projectRoutes);

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Error handling
app.use(errorHandler);

export default app;
