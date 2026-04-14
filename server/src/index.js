require('dotenv').config();

const express = require('express');
const cors = require('cors');
const { pool } = require('./config/db');
const { errorHandler } = require('./middleware/errorHandler');
const DecayService = require('./services/decayService');

const app = express();

// ─── Middleware ───────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json());

// ─── Health Check ────────────────────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ─── Routes ──────────────────────────────────────────────────────────────────
app.use('/api/auth', require('./routes/auth'));
app.use('/api/companies', require('./routes/companies'));
app.use('/api/jobs', require('./routes/jobs'));
app.use('/api/applications', require('./routes/applications'));

// ─── Global Error Handler (must be last) ─────────────────────────────────────
app.use(errorHandler);

// ─── Start Server ────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
const DECAY_INTERVAL = parseInt(process.env.DECAY_SWEEP_INTERVAL_MS, 10) || 60000;

app.listen(PORT, () => {
  console.log(`\n🚀 ATS Pipeline Server running on port ${PORT}`);
  console.log(`   Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`   Database: ${process.env.DATABASE_URL ? 'connected' : 'not configured'}`);
  console.log(`   Decay sweep interval: ${DECAY_INTERVAL}ms\n`);

  // Start the decay sweep scheduler
  const decayService = new DecayService(pool);
  decayService.start(DECAY_INTERVAL);

  // Graceful shutdown
  process.on('SIGINT', () => {
    console.log('\nShutting down gracefully...');
    decayService.stop();
    pool.end().then(() => {
      console.log('Database pool closed');
      process.exit(0);
    });
  });

  process.on('SIGTERM', () => {
    decayService.stop();
    pool.end().then(() => process.exit(0));
  });
});

module.exports = app;
