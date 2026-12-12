import express from 'express';
import cors from 'cors';
import projectRoutes from './routes/projects.js';
import { errorHandler } from './middleware/index.js';

/**
 * The Express app, without `listen` — `index.ts` starts it, and tests import
 * it without opening a port.
 */
const app = express();

// Middleware
app.use(cors({ origin: 'http://localhost:5173' }));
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
