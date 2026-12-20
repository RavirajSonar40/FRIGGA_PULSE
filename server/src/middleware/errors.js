export function notFound(req, res) {
  res.status(404).json({ error: 'Route not found' });
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 600 ? error.status : 500;
  if (status >= 500) console.error('Request failed:', error.name);
  const message = status >= 500 ? 'Internal server error' :
    error.type === 'entity.parse.failed' ? 'Invalid JSON request' : error.message;
  res.status(status).json({ error: message });
}
