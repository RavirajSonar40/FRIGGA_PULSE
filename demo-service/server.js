import express from 'express';

if (process.env.NODE_ENV === 'production') throw new Error('The Pulse demo service is development-only');

const configuredDelay = Number(process.env.DEMO_SLOW_DELAY_MS ?? 1500);
if (!Number.isInteger(configuredDelay) || configuredDelay < 100 || configuredDelay > 15000) {
  throw new Error('DEMO_SLOW_DELAY_MS must be between 100 and 15000');
}

const app = express();
app.use(express.json({ limit: '1kb' }));
let mode = 'healthy';
let delayMs = configuredDelay;

app.get('/health', (req, res) => {
  if (mode === 'down') return res.status(503).json({ status: 'unavailable' });
  if (mode === 'slow') {
    const timer = setTimeout(() => res.json({ status: 'ok', mode: 'slow' }), delayMs);
    res.once('close', () => clearTimeout(timer));
    return;
  }
  res.json({ status: 'ok', mode: 'healthy' });
});

app.post('/mode/healthy', (_req, res) => {
  mode = 'healthy';
  res.json({ mode });
});
app.post('/mode/slow', (req, res) => {
  const delay = req.body?.delayMs ?? configuredDelay;
  if (!Number.isInteger(delay) || delay < 100 || delay > 15000) {
    return res.status(400).json({ error: 'delayMs must be between 100 and 15000' });
  }
  delayMs = delay;
  mode = 'slow';
  res.json({ mode, delayMs });
});
app.post('/mode/down', (_req, res) => {
  mode = 'down';
  res.json({ mode });
});

app.listen(4000, '127.0.0.1', () => console.log('Pulse demo service listening on http://127.0.0.1:4000'));
