const db = require('./database');
const { notifyContacts, logEscalationEvent } = require('./escalation');

async function createAlert({ user_id = 'USER-01', latitude = 15.3647, longitude = 75.1240, battery = 78, timeout_seconds = 60 }) {
  const alertId = `SC-${db.memory.nextSeq++}`;
  const now = new Date().toISOString();

  const alert = {
    alert_id: alertId,
    user_id,
    status: 'active',
    latitude,
    longitude,
    battery,
    timeout_seconds: Number(timeout_seconds),
    current_tier: 1,
    peak_tier: 1,
    escalation_halted: false,
    next_escalation_at: Date.now() + Number(timeout_seconds) * 1000,
    created_at: now,
    resolved_at: null
  };

  db.memory.emergency_alerts.unshift(alert);
  if (db.supabase) {
    await db.supabase.from('emergency_alerts').insert(alert);
  }

  await logEscalationEvent(alertId, 'SOS_CREATED', `Emergency alert ${alertId} created.`);
  await notifyContacts(alert, 1);

  return alert;
}

async function getLocation(alertId, contactId) {
  const alert = db.memory.emergency_alerts.find((a) => a.alert_id === alertId);
  if (!alert) return { status: 404, error: 'Alert not found' };

  const contact = db.memory.trusted_contacts.find(
    (c) => c.contact_id === contactId && c.user_id === alert.user_id && c.authorized
  );
  if (!contact) {
    return { status: 403, error: 'Forbidden: contact is not authorized to view location' };
  }

  const updates = db.memory.location_updates.filter((u) => u.alert_id === alertId);
  return {
    status: 200,
    data: {
      alert_id: alertId,
      latitude: alert.latitude,
      longitude: alert.longitude,
      maps_url: `https://maps.google.com/?q=${alert.latitude},${alert.longitude}`,
      history: updates.slice(0, 20)
    }
  };
}

async function updateBattery(alertId, { battery, charging = false, latitude, longitude, accuracy = 10 }) {
  const alert = db.memory.emergency_alerts.find((a) => a.alert_id === alertId);
  if (!alert) return null;

  const now = new Date().toISOString();
  if (typeof battery === 'number') {
    alert.battery = battery;
    const batRow = { id: `BAT-${Date.now()}`, alert_id: alertId, battery_percentage: battery, charging, recorded_at: now };
    db.memory.battery_updates.unshift(batRow);
    if (db.supabase) await db.supabase.from('battery_updates').insert(batRow);
  }

  if (typeof latitude === 'number' && typeof longitude === 'number') {
    alert.latitude = latitude;
    alert.longitude = longitude;
    const locRow = { id: `LOC-${Date.now()}`, alert_id: alertId, latitude, longitude, accuracy, recorded_at: now };
    db.memory.location_updates.unshift(locRow);
    if (db.supabase) await db.supabase.from('location_updates').insert(locRow);
  }

  return alert;
}

async function acknowledgeAlert(alertId, contactId, responseStatus = 'acknowledged') {
  const alert = db.memory.emergency_alerts.find((a) => a.alert_id === alertId);
  if (!alert) return { status: 404, error: 'Alert not found' };

  const contact = db.memory.trusted_contacts.find(
    (c) => c.contact_id === contactId && c.user_id === alert.user_id && c.authorized
  );
  if (!contact) return { status: 403, error: 'Unauthorized responder' };

  const now = new Date().toISOString();
  let ack = db.memory.acknowledgments.find(
    (a) => a.alert_id === alertId && a.contact_id === contactId
  );

  if (!ack) {
    ack = {
      ack_id: `ACK-${Date.now()}`,
      alert_id: alertId,
      contact_id: contactId,
      contact_name: contact.name,
      priority: contact.priority,
      status: responseStatus,
      notified_at: now,
      responded_at: now
    };
    db.memory.acknowledgments.push(ack);
  } else {
    ack.status = responseStatus;
    ack.responded_at = now;
  }

  if (responseStatus === 'acknowledged') {
    alert.status = 'acknowledged';
    alert.escalation_halted = true;
    alert.next_escalation_at = null;
    await logEscalationEvent(alertId, 'RESPONDER_ACK', `${contact.name} acknowledged ${alertId}. Escalation halted.`);
  }

  if (db.supabase) await db.supabase.from('acknowledgments').upsert(ack);
  return { status: 200, data: { alert, acknowledgment: ack } };
}

async function resolveAlert(alertId, status = 'resolved') {
  const alert = db.memory.emergency_alerts.find((a) => a.alert_id === alertId);
  if (!alert) return null;

  alert.status = status;
  alert.resolved_at = new Date().toISOString();
  alert.escalation_halted = true;
  alert.next_escalation_at = null;

  await logEscalationEvent(alertId, 'ALERT_CLOSED', `Alert ${alertId} marked as ${status}.`);
  if (db.supabase) {
    await db.supabase.from('emergency_alerts').update({ status, resolved_at: alert.resolved_at }).eq('alert_id', alertId);
  }
  return alert;
}

module.exports = {
  createAlert,
  getLocation,
  updateBattery,
  acknowledgeAlert,
  resolveAlert
};
