// Builds the Express app. The database and clock are passed in so tests
// can use an in-memory database and a fixed date.
const path = require('path');
const express = require('express');
const { identify } = require('./middleware/auth');
const {
  requestLogger, securityHeaders, apiNotFound, errorHandler,
} = require('./middleware/common');

function createApp({ db, now = () => new Date() }) {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.locals.db = db;
  app.locals.now = now;

  app.use(requestLogger);
  app.use(securityHeaders);
  app.use(express.json({ limit: '100kb' }));

  app.use('/api', identify);
  app.use('/api', require('./routes/public'));
  app.use('/api/auth', require('./routes/auth'));
  app.use('/api/members', require('./routes/members'));
  app.use('/api/payments', require('./routes/payments'));
  app.use('/api/checkins', require('./routes/checkins'));
  app.use('/api/stats', require('./routes/stats'));
  app.use('/api', apiNotFound);

  app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'] }));
  app.use((req, res) => res.status(404).sendFile(path.join(__dirname, '..', 'public', '404.html')));

  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
