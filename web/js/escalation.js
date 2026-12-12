(function () {
  const Store = window.SafeConnectStore;

  let escalationInterval = null;
  let onToastCallback = null;

  function addLogEntry(s, alertId, eventType, message, level = 'info') {
    const entry = {
      log_id: `LOG-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
      alert_id: alertId,
      event_type: eventType,
      message,
      level,
      created_at: new Date().toISOString()
    };
    s.tables.escalation_logs.unshift(entry);
    if (s.tables.escalation_logs.length > 150) s.tables.escalation_logs.pop();
    Store.syncSupabaseInsert('escalation_logs', entry);
  }

  function dispatchBrowserNotification(title, body) {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        new Notification(title, { body });
      } catch {
        // Ignore browser notification restrictions
      }
    }
  }

  function notifyContactsForTier(s, alert, tierPriority) {
    const authorizedContacts = s.tables.trusted_contacts
      .filter((c) => c.user_id === alert.user_id && c.authorized && Number(c.priority) === Number(tierPriority));

    if (authorizedContacts.length === 0) return [];

    const newlyNotified = [];
    const now = new Date().toISOString();

    authorizedContacts.forEach((contact) => {
      const ackRecord = s.tables.acknowledgments.find(
        (a) => a.alert_id === alert.alert_id && a.contact_id === contact.contact_id
      );

      // Duplicate prevention: never re-notify an already notified or acknowledged contact
      if (ackRecord && ackRecord.notified_at) return;

      if (ackRecord) {
        ackRecord.status = 'waiting';
        ackRecord.notified_at = now;
      } else {
        s.tables.acknowledgments.push({
          ack_id: `ACK-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
          alert_id: alert.alert_id,
          contact_id: contact.contact_id,
          contact_name: contact.name,
          priority: contact.priority,
          status: 'waiting',
          notified_at: now,
          responded_at: null
        });
      }

      const dispatchItem = {
        id: `DSP-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
        alert_id: alert.alert_id,
        contact_id: contact.contact_id,
        contact_name: contact.name,
        channel: contact.channel,
        priority: contact.priority,
        access_token: contact.access_token,
        message: `SIMULATED SOS ALERT (${alert.alert_id}): ${alert.user_name} needs help! Battery ${alert.battery}%.`,
        maps_url: `https://maps.google.com/?q=${alert.latitude},${alert.longitude}`,
        sent_at: now
      };
      s.dispatchLog.unshift(dispatchItem);
      if (s.dispatchLog.length > 60) s.dispatchLog.pop();
      newlyNotified.push(contact);
    });

    if (newlyNotified.length > 0) {
      const names = newlyNotified.map((c) => c.name).join(', ');
      addLogEntry(
        s,
        alert.alert_id,
        `NOTIFY_TIER_${tierPriority}`,
        `Dispatched simulated Push/SMS notification to Priority ${tierPriority}: ${names}.`,
        tierPriority === 1 ? 'danger' : 'warn'
      );
      if (onToastCallback) {
        onToastCallback(`Simulated alert sent to Priority ${tierPriority}: ${names}`, tierPriority === 1 ? 'danger' : 'warn');
      }
      dispatchBrowserNotification(
        `SafeConnect SOS (${alert.alert_id})`,
        `Simulated alert dispatched to Priority ${tierPriority}: ${names}`
      );
    }

    return newlyNotified;
  }

  function getDistinctPriorities(s, userId) {
    const priorities = s.tables.trusted_contacts
      .filter((c) => c.user_id === userId && c.authorized)
      .map((c) => Number(c.priority));
    return Array.from(new Set(priorities)).sort((a, b) => a - b);
  }

  function shouldStopEscalation(s, alert) {
    const policy = s.settings.stoppingPolicy || 'any';
    const acks = s.tables.acknowledgments.filter((a) => a.alert_id === alert.alert_id && a.status === 'acknowledged');
    if (policy === 'any') return acks.length > 0;
    if (policy === 'priority1') return acks.some((a) => Number(a.priority) === 1);
    return false;
  }

  function createAlert() {
    const user = Store.getCurrentUser();
    if (!user) {
      if (onToastCallback) onToastCallback('Please sign in or use Demo Quick-Login first.', 'warn');
      return null;
    }

    const existing = Store.getActiveAlert();
    if (existing) {
      if (onToastCallback) onToastCallback(`Alert ${existing.alert_id} is already active.`, 'warn');
      return existing;
    }

    let createdAlert = null;
    const now = new Date().toISOString();

    Store.mutate((s) => {
      const alertId = `SC-${s.nextAlertSeq++}`;
      const priorities = getDistinctPriorities(s, user.user_id);
      const firstTier = priorities[0] || 1;
      const timeoutSeconds = Number(s.settings.timeoutSeconds || 30);

      createdAlert = {
        alert_id: alertId,
        user_id: user.user_id,
        user_name: user.name,
        status: 'active',
        latitude: s.telemetry.latitude,
        longitude: s.telemetry.longitude,
        battery: s.telemetry.battery,
        timeout_seconds: timeoutSeconds,
        current_tier: firstTier,
        peak_tier: firstTier,
        escalation_halted: false,
        next_escalation_at: priorities.length > 1 ? Date.now() + timeoutSeconds * 1000 : null,
        created_at: now,
        resolved_at: null,
        responded_by: null
      };

      s.tables.emergency_alerts.unshift(createdAlert);

      // Initialize acknowledgment rows for all authorized contacts
      const contacts = s.tables.trusted_contacts
        .filter((c) => c.user_id === user.user_id && c.authorized)
        .sort((a, b) => a.priority - b.priority);

      contacts.forEach((c) => {
        s.tables.acknowledgments.push({
          ack_id: `ACK-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
          alert_id: alertId,
          contact_id: c.contact_id,
          contact_name: c.name,
          priority: c.priority,
          status: 'not_notified',
          notified_at: null,
          responded_at: null
        });
      });

      addLogEntry(
        s,
        alertId,
        'SOS_CREATED',
        `Emergency SOS ${alertId} triggered at ${s.telemetry.latitude}, ${s.telemetry.longitude} (Battery ${s.telemetry.battery}%).`,
        'danger'
      );

      if (contacts.length === 0) {
        addLogEntry(s, alertId, 'NO_CONTACTS', 'No authorized trusted contacts configured!', 'warn');
      } else {
        notifyContactsForTier(s, createdAlert, firstTier);
      }

      Store.syncSupabaseInsert('emergency_alerts', createdAlert);
    });

    Store.syncRemote('/api/alerts', 'POST', createdAlert);
    startScheduler();
    return createdAlert;
  }

  function escalateAlert(force = false) {
    const active = Store.getActiveAlert();
    if (!active) return false;
    if (active.status === 'resolved' || active.status === 'cancelled') return false;

    let escalated = false;
    Store.mutate((s) => {
      const alert = s.tables.emergency_alerts.find((a) => a.alert_id === active.alert_id);
      if (!alert || alert.status === 'resolved' || alert.status === 'cancelled') return;

      if (alert.escalation_halted || shouldStopEscalation(s, alert)) {
        alert.escalation_halted = true;
        alert.next_escalation_at = null;
        return;
      }

      if (!force && alert.next_escalation_at && Date.now() < alert.next_escalation_at) {
        return;
      }

      const priorities = getDistinctPriorities(s, alert.user_id);
      const nextTier = priorities.find((p) => p > alert.current_tier);

      if (!nextTier) {
        alert.next_escalation_at = null;
        addLogEntry(
          s,
          alert.alert_id,
          'ESCALATION_EXHAUSTED',
          `All authorized contact priority tiers have been notified for ${alert.alert_id}.`,
          'warn'
        );
        return;
      }

      alert.current_tier = nextTier;
      alert.peak_tier = Math.max(alert.peak_tier || 1, nextTier);
      const hasMoreAfter = priorities.some((p) => p > nextTier);
      alert.next_escalation_at = hasMoreAfter ? Date.now() + Number(alert.timeout_seconds) * 1000 : null;

      addLogEntry(
        s,
        alert.alert_id,
        'AUTO_ESCALATED',
        `No qualifying response within ${alert.timeout_seconds}s. Escalated ${alert.alert_id} to Priority ${nextTier}.`,
        'warn'
      );

      notifyContactsForTier(s, alert, nextTier);
      escalated = true;
    });

    if (escalated) {
      Store.syncRemote(`/api/alerts/${active.alert_id}/escalate`, 'POST', {});
    }
    return escalated;
  }

  function acknowledgeAlert(contactId, responseStatus = 'acknowledged') {
    const active = Store.getActiveAlert();
    if (!active) return { ok: false, error: 'No active alert.' };

    let result = { ok: false, error: 'Contact not authorized.' };
    const now = new Date().toISOString();

    Store.mutate((s) => {
      const alert = s.tables.emergency_alerts.find((a) => a.alert_id === active.alert_id);
      const contact = s.tables.trusted_contacts.find(
        (c) => c.contact_id === contactId && c.user_id === alert.user_id
      );

      if (!contact || !contact.authorized) {
        result = { ok: false, error: 'Access denied: contact is not authorized.' };
        return;
      }

      let ack = s.tables.acknowledgments.find(
        (a) => a.alert_id === alert.alert_id && a.contact_id === contact.contact_id
      );
      if (!ack) {
        ack = {
          ack_id: `ACK-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
          alert_id: alert.alert_id,
          contact_id: contact.contact_id,
          contact_name: contact.name,
          priority: contact.priority,
          status: responseStatus,
          notified_at: now,
          responded_at: now
        };
        s.tables.acknowledgments.push(ack);
      } else {
        ack.status = responseStatus;
        ack.notified_at = ack.notified_at || now;
        ack.responded_at = now;
      }

      if (responseStatus === 'acknowledged') {
        alert.status = 'acknowledged';
        alert.responded_by = alert.responded_by
          ? `${alert.responded_by}, ${contact.name}`
          : contact.name;

        const stopNow = shouldStopEscalation(s, alert);
        if (stopNow) {
          alert.escalation_halted = true;
          alert.next_escalation_at = null;
        }

        addLogEntry(
          s,
          alert.alert_id,
          'RESPONDER_ACK',
          `${contact.name} (Priority ${contact.priority}) pressed "I'm Responding".${stopNow ? ' Automatic escalation stopped per policy.' : ' Escalation continues per policy.'}`,
          'success'
        );

        if (onToastCallback) {
          onToastCallback(`${contact.name} acknowledged ${alert.alert_id}!`, 'success');
        }
      } else {
        addLogEntry(
          s,
          alert.alert_id,
          'RESPONDER_DECLINED',
          `${contact.name} marked "Unable to respond". Escalation remains active.`,
          'warn'
        );
        if (onToastCallback) {
          onToastCallback(`${contact.name} cannot respond — escalation continues.`, 'warn');
        }
      }

      Store.syncSupabaseInsert('acknowledgments', ack);
      result = { ok: true, alert };
    });

    if (result.ok) {
      Store.syncRemote(`/api/alerts/${active.alert_id}/acknowledge`, 'POST', { contactId, responseStatus });
    }
    return result;
  }

  function resolveAlert(resolutionStatus = 'resolved') {
    const active = Store.getActiveAlert();
    if (!active) return false;
    const now = new Date().toISOString();

    Store.mutate((s) => {
      const alert = s.tables.emergency_alerts.find((a) => a.alert_id === active.alert_id);
      if (!alert) return;
      alert.status = resolutionStatus;
      alert.resolved_at = now;
      alert.next_escalation_at = null;
      alert.escalation_halted = true;

      addLogEntry(
        s,
        alert.alert_id,
        resolutionStatus === 'cancelled' ? 'ALERT_CANCELLED' : 'ALERT_RESOLVED',
        `Emergency alert ${alert.alert_id} marked as ${resolutionStatus.toUpperCase()}. Escalation closed.`,
        'success'
      );
    });

    Store.syncRemote(`/api/alerts/${active.alert_id}/resolve`, 'POST', { status: resolutionStatus });
    if (onToastCallback) {
      onToastCallback(`Alert ${active.alert_id} ${resolutionStatus}.`, 'success');
    }
    return true;
  }

  function startScheduler() {
    if (escalationInterval) return;
    escalationInterval = setInterval(() => {
      const active = Store.getActiveAlert();
      if (!active) return;
      if (active.next_escalation_at && !active.escalation_halted && Date.now() >= active.next_escalation_at) {
        escalateAlert(false);
      }
    }, 1000);
  }

  window.SafeConnectEscalation = {
    init: (toastFn) => {
      onToastCallback = toastFn;
      startScheduler();
    },
    createAlert,
    escalateAlert,
    acknowledgeAlert,
    resolveAlert
  };
})();
