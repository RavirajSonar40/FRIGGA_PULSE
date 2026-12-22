import express from 'express';

const controlToken = process.env.DEMO_CONTROL_TOKEN;
if (process.env.NODE_ENV === 'production' && (!controlToken || controlToken.length < 32)) {
  throw new Error('DEMO_CONTROL_TOKEN must be at least 32 characters in production');
}

const configuredDelay = Number(process.env.DEMO_SLOW_DELAY_MS ?? 1500);
if (!Number.isInteger(configuredDelay) || configuredDelay < 100 || configuredDelay > 15000) {
  throw new Error('DEMO_SLOW_DELAY_MS must be between 100 and 15000');
}

const app = express();
app.use(express.json({ limit: '1kb' }));
let mode = 'healthy';
let delayMs = configuredDelay;

app.get('/', (_req, res) => res.type('html').send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Pulse Demo Service</title><style>body{margin:0;background:#0b1220;color:#f8fafc;font:16px system-ui;min-height:100vh;display:grid;place-items:center;padding:20px;box-sizing:border-box}.panel{width:min(100%,540px);background:#151d2c;border:1px solid #2b394d;border-radius:16px;padding:32px;box-sizing:border-box}h1{margin:0 0 6px}p{color:#a5b4c8;line-height:1.5}.tag{font-size:12px;text-transform:uppercase;letter-spacing:.16em;color:#34d399;font-weight:700}.status{padding:16px;border:1px solid #2b394d;border-radius:9px;margin:24px 0}button{background:#34d399;color:#071a14;border:0;border-radius:8px;padding:11px 16px;font-weight:700;cursor:pointer;margin:5px 5px 5px 0}button:focus-visible,input:focus-visible{outline:2px solid #34d399;outline-offset:3px}input{background:#0b1220;border:1px solid #2b394d;border-radius:8px;color:white;padding:10px;width:100px}code{color:#f8fafc;overflow-wrap:anywhere}#feedback{min-height:24px}</style></head><body><main class="panel"><div class="tag">Public demo</div><h1>Pulse demo service</h1><p>Control the real HTTP response used by the monitoring engine.</p><div class="status"><strong>Current mode: <span id="mode"></span></strong><p>Endpoint: <code>/health</code></p><p id="behavior"></p></div><label for="delay">Slow delay (100–15000 ms)</label><br><input id="delay" type="number" min="100" max="15000" value="${configuredDelay}"><div><button data-mode="healthy">Healthy</button><button data-mode="slow">Slow</button><button data-mode="down">Down</button></div><p role="status" id="feedback"></p></main><script>const descriptions={healthy:'HTTP 200 · immediate response',slow:'HTTP 200 · delayed response',down:'HTTP 503 · unavailable'};async function load(){const r=await fetch('/mode');const state=await r.json();document.getElementById('mode').textContent=state.mode;document.getElementById('behavior').textContent=descriptions[state.mode]+(state.mode==='slow'?' ('+state.delayMs+' ms)':'');document.getElementById('delay').value=state.delayMs}document.querySelectorAll('button[data-mode]').forEach(button=>button.addEventListener('click',async()=>{const mode=button.dataset.mode;const token=window.prompt('Demo control token');if(!token)return;const delayMs=Number(document.getElementById('delay').value);const feedback=document.getElementById('feedback');try{const response=await fetch('/mode/'+mode,{method:'POST',headers:{'Content-Type':'application/json','x-demo-control-token':token},body:mode==='slow'?JSON.stringify({delayMs}):'{}'});const result=await response.json();if(!response.ok)throw Error(result.error||'Mode change failed');feedback.textContent='Mode changed. Pulse will detect the next real check.';await load()}catch(error){feedback.textContent=error.message}}));load().catch(()=>document.getElementById('feedback').textContent='Unable to load demo mode.');</script></body></html>`));
app.get('/mode', (_req, res) => res.json({ mode, delayMs }));

app.use('/mode', (req, res, next) => {
  if (req.method === 'POST' && controlToken && req.get('x-demo-control-token') !== controlToken) {
    return res.status(401).json({ error: 'Invalid demo control token' });
  }
  next();
});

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

const port = Number(process.env.PORT ?? 4000);
app.listen(port, '0.0.0.0', () => console.log(`Pulse demo service listening on port ${port}`));
