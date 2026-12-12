const db = require('./database');

async function logEscalationEvent(alertId, eventType, message) {
  const row = {
    log_id: `LOG-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
    alert_id: alertId,
    event_type: eventType,
    message,
    created_at: new Date().toISOString()
  };
  db.memory.escalation_logs.unshift(row);
  if (db.supabase) {
    await db.supabase.from('escalation_logs').insert(row);
  }
  return row;
}

async function notifyContacts(alert, tierPriority) {
  const contacts = db.memory.trusted_contacts.filter(
    (c) => c.user_id === alert.user_id && c.authorized && Number(c.priority) === Number(tierPriority)
  );

  const now = new Date().toISOString();
  const notified = [];

  for (const contact of contacts) {
    const existingAck = db.memory.acknowledgments.find(
      (a) => a.alert_id === alert.alert_id && a.contact_id === contact.contact_id
    );

    // Duplicate notification guard
    if (existingAck && existingAck.notified_at) continue;

    const ackRow = existingAck || {
      ack_id: `ACK-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
      alert_id: alert.alert_id,
      contact_id: contact.contact_id,
      contact_name: contact.name,
      priority: contact.priority,
      status: 'waiting',
      notified_at: now,
      responded_at: null
    };

    ackRow.status = 'waiting';
    ackRow.notified_at = now;
    if (!existingAck) db.memory.acknowledgments.push(ackRow);

    if (db.supabase) {
      await db.supabase.from('acknowledgments').upsert(ackRow);
    }

    notified.push(contact);
  }

  if (notified.length > 0) {
    await logEscalationEvent(
      alert.alert_id,
      `NOTIFY_TIER_${tierPriority}`,
      `Simulated Push/SMS sent to Priority ${tierPriority}: ${notified.map((c) => c.name).join(', ')}`
    );
  }

  return notified;
}

function shouldStopEscalation(alert) {
  const acks = db.memory.acknowledgments.filter(
    (a) => a.alert_id === alert.alert_id && a.status === 'acknowledged'
  );
  return acks.length > 0;
}

async function escalateAlert(alertId, force = false) {
  const alert = db.memory.emergency_alerts.find((a) => a.alert_id === alertId);
  if (!alert) return { escalated: false, reason: 'Alert not found' };

  // Resolved or cancelled alerts must never escalate
  if (alert.status === 'resolved' || alert.status === 'cancelled') {
    return { escalated: false, reason: 'Alert is closed' };
  }

  if (alert.escalation_halted || shouldStopEscalation(alert)) {
    alert.escalation_halted = true;
    alert.next_escalation_at = null;
    return { escalated: false, reason: 'Escalation halted by acknowledgment' };
  }

  if (!force && alert.next_escalation_at && Date.now() < alert.next_escalation_at) {
    return { escalated: false, reason: 'Timeout not yet reached' };
  }

  const priorities = Array.from(
    new Set(
      db.memory.trusted_contacts
        .filter((c) => c.user_id === alert.user_id && c.authorized)
        .map((c) => Number(c.priority))
    )
  ).sort((a, b) => a - b);

  const nextTier = priorities.find((p) => p > alert.current_tier);
  if (!nextTier) {
    alert.next_escalation_at = null;
    await logEscalationEvent(alert.alert_id, 'ESCALATION_EXHAUSTED', 'All priority tiers notified.');
    return { escalated: false, reason: 'No further tiers' };
  }

  alert.current_tier = nextTier;
  alert.peak_tier = Math.max(alert.peak_tier || 1, nextTier);
  const hasMore = priorities.some((p) => p > nextTier);
  alert.next_escalation_at = hasMore ? Date.now() + alert.timeout_seconds * 1000 : null;

  await logEscalationEvent(
    alert.alert_id,
    'AUTO_ESCALATED',
    `Escalated ${alert.alert_id} to Priority ${nextTier} after ${alert.timeout_seconds}s timeout.`
  );
  await notifyContacts(alert, nextTier);

  return { escalated: true, tier: nextTier, alert };
}

function startEscalationScheduler(intervalMs = 1000) {
  return setInterval(async () => {
    const activeAlerts = db.memory.emergency_alerts.filter(
      (a) => a.status === 'active' && !a.escalation_halted && a.next_escalation_at
    );
    for (const alert of activeAlerts) {
      if (Date.now() >= alert.next_escalation_at) {
        await escalateAlert(alert.alert_id, false);
      }
    }
  }, intervalMs);
}

module.exports = {
  notifyContacts,
  escalateAlert,
  logEscalationEvent,
  startEscalationScheduler
};
