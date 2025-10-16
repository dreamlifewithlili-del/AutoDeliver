require('dotenv').config();
const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');

const db = require('./lib/db');
const { downloadRouter } = require('./lib/downloads');
const adminRoutes = require('./routes/admin');
const webhookRoutes = require('./routes/webhooks');
const delivery = require('./services/delivery');

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
const app = express();

app.set('trust proxy', true);
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use('/public', express.static(path.join(__dirname, 'public')));
app.use(cookieParser());
app.use(express.urlencoded({ extended: true }));
app.use(express.json({ limit: '1mb' }));

app.get('/healthz', (_req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

app.use('/d', downloadRouter);
app.use('/webhooks', webhookRoutes);
app.use('/', adminRoutes);

// Initialize background delivery processing (re-queues pending/retrying deliveries on startup)
delivery.resumePendingDeliveries().catch((err) => {
  console.error('Failed to resume deliveries:', err);
});

if (!process.env.SKIP_LISTEN) {
  app.listen(PORT, () => {
    console.log(`AutoDeliver listening on http://localhost:${PORT}`);
  });
}

module.exports = app;
