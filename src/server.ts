import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { analyzeRouter } from './routes/analyze.js';
import { parseDocumentRouter } from './routes/parseDocument.js';
import { exportDocumentRouter } from './routes/exportDocument.js';

const app = express();
const port = Number(process.env.PORT) || 4000;
const corsOrigin = process.env.CORS_ORIGIN || 'http://localhost:3000';

app.use(cors({ origin: corsOrigin }));
app.use(express.json({ limit: '5mb' }));

app.get(['/health', '/api/health'], (_req, res) => {
  res.json({ status: 'ok', service: 'briefready-backend' });
});

app.use('/api', analyzeRouter);
app.use('/api', parseDocumentRouter);
app.use('/api', exportDocumentRouter);

app.listen(port, () => {
  console.log(`BriefReady backend listening on http://localhost:${port}`);
});
