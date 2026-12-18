export function notFoundHandler(req, res) {
  res.status(404).json({
    error: `Route not found: ${req.method} ${req.originalUrl}`,
  });
}

export function errorHandler(err, req, res, _next) {
  if (err.name === 'MulterError') return res.status(400).json({ error: 'Submit exactly one file within the size limit.' });
  if (err.statusCode === 400) return res.status(400).json({ error: err.message, code: err.code });

  if (err.name === 'ValidationError') {
    return res.status(400).json({
      error: 'Validation failed',
      details: Object.values(err.errors).map((e) => e.message),
    });
  }

  if (err.name === 'CastError') {
    return res.status(400).json({ error: 'Invalid identifier format' });
  }

  if (err.code === 11000) {
    return res.status(409).json({
      error: 'Duplicate record exists',
      fields: Object.keys(err.keyPattern || {}),
    });
  }

  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ error: 'Uploaded file exceeds the 5MB limit' });
  }

  const status = err.statusCode || 500;
  res.status(status).json({
    error: status >= 500 ? 'Could not complete the request.' : 'Invalid request.',
  });
}
