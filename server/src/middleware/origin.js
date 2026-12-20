const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);

export function rejectUntrustedOrigins(allowedOrigins) {
  return (req, res, next) => {
    const origin = req.get('Origin');
    if (!safeMethods.has(req.method) && (
      (origin && !allowedOrigins.includes(origin)) ||
      (!origin && req.get('Sec-Fetch-Site') === 'cross-site')
    )) {
      return res.status(403).json({ error: 'Untrusted request origin' });
    }
    next();
  };
}
