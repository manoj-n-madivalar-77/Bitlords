require('dotenv').config();
const express = require('express');
const cors = require('cors');
const db = require('./database');
const alerts = require('./alerts');
const { escalateAlert, startEscalationScheduler } = require('./escalation');

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'SafeConnect Backend API',
    supabaseConnected: db.isSupabaseEnabled,
    timestamp: new Date().toISOString()
  });
});

app.get('/api/alerts', (_req, res) => {
  res.json({
    alerts: db.memory.emergency_alerts,
    acknowledgments: db.memory.acknowledgments,
    escalation_logs: db.memory.escalation_logs
  });
});

app.post('/api/alerts', async (req, res) => {
  const alert = await alerts.createAlert(req.body || {});
  res.status(201).json({ alert });
});

app.get('/api/alerts/:alertId/location', async (req, res) => {
  const contactId = req.query.contactId || req.headers['x-contact-id'];
  const result = await alerts.getLocation(req.params.alertId, contactId);
  res.status(result.status).json(result.data || { error: result.error });
});

app.post('/api/alerts/:alertId/telemetry', async (req, res) => {
  const updated = await alerts.updateBattery(req.params.alertId, req.body || {});
  if (!updated) return res.status(404).json({ error: 'Alert not found' });
  res.json({ alert: updated });
});

app.post('/api/alerts/:alertId/acknowledge', async (req, res) => {
  const { contactId, responseStatus } = req.body || {};
  const result = await alerts.acknowledgeAlert(req.params.alertId, contactId, responseStatus);
  res.status(result.status).json(result.data || { error: result.error });
});

app.post('/api/alerts/:alertId/escalate', async (req, res) => {
  const result = await escalateAlert(req.params.alertId, true);
  res.json(result);
});

app.post('/api/alerts/:alertId/resolve', async (req, res) => {
  const { status } = req.body || {};
  const alert = await alerts.resolveAlert(req.params.alertId, status || 'resolved');
  if (!alert) return res.status(404).json({ error: 'Alert not found' });
  res.json({ alert });
});

startEscalationScheduler(1000);

app.listen(PORT, () => {
  console.log(`SafeConnect Backend listening on http://localhost:${PORT} (Supabase: ${db.isSupabaseEnabled})`);
});
