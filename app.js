(function () {
  const Config = window.SafeConnectConfig;
  const Store = window.SafeConnectStore;
  const Telemetry = window.SafeConnectTelemetry;
  const Escalation = window.SafeConnectEscalation;
  const MapView = window.SafeConnectMap;

  let currentView = 'sos';
  let selectedResponderContactId = null;

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  function formatRelativeAge(iso) {
    if (!iso) return 'Unknown';
    const secs = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (secs < 5) return 'Just now';
    if (secs < 60) return `${secs}s ago`;
    return `${Math.floor(secs / 60)}m ${secs % 60}s ago`;
  }

  function showToast(message, type = 'info') {
    const stack = document.getElementById('toastStack');
    if (!stack) return;
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.innerHTML = `<strong>SafeConnect</strong><div>${esc(message)}</div>`;
    stack.prepend(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(16px)';
      toast.style.transition = 'all 0.25s ease';
      setTimeout(() => toast.remove(), 260);
    }, 4500);
  }

  function switchView(viewName) {
    currentView = viewName;
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    document.getElementById(`view-${viewName}`)?.classList.add('active');

    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });

    if (viewName === 'tracking') {
      MapView.invalidateSize();
    }
    render();
  }

  function openAuthOverlay(allowClose = true) {
    const overlay = document.getElementById('authOverlay');
    const closeBtn = document.getElementById('closeAuthOverlayBtn');
    overlay.classList.remove('hidden');
    closeBtn.classList.toggle('hidden', !allowClose);
  }

  function closeAuthOverlay() {
    document.getElementById('authOverlay').classList.add('hidden');
  }

  function renderHeader(state, user, activeAlert) {
    const pill = document.getElementById('globalStatusPill');
    const pillText = document.getElementById('globalStatusText');
    pill.className = 'status-pill';

    if (!activeAlert) {
      pill.classList.add('status-ready');
      pillText.textContent = 'System Ready';
    } else if (activeAlert.status === 'acknowledged') {
      pill.classList.add('status-ack');
      pillText.textContent = `ACKNOWLEDGED: ${activeAlert.alert_id}`;
    } else {
      pill.classList.add('status-active');
      pillText.textContent = `ACTIVE SOS: ${activeAlert.alert_id}`;
    }

    const userChip = document.getElementById('userChip');
    const openAuthBtn = document.getElementById('openAuthBtn');
    if (user) {
      userChip.classList.remove('hidden');
      openAuthBtn.classList.add('hidden');
      const initials = user.name
        .split(' ')
        .map((p) => p[0])
        .join('')
        .slice(0, 2)
        .toUpperCase();
      document.getElementById('userAvatar').textContent = initials || 'SC';
      document.getElementById('userNameShort').textContent = user.name;
    } else {
      userChip.classList.add('hidden');
      openAuthBtn.classList.remove('hidden');
    }

    const responderBadge = document.getElementById('responderBadge');
    if (activeAlert && activeAlert.status === 'active') {
      responderBadge.classList.remove('hidden');
      responderBadge.textContent = '!';
    } else {
      responderBadge.classList.add('hidden');
    }

    const engineLabel = document.getElementById('engineModeLabel');
    engineLabel.textContent = state.settings.backendUrl ? 'Node API + Local' : 'Local Engine';
  }

  function renderSosView(state, user, activeAlert, contacts) {
    const sosRing = document.getElementById('sosRing');
    const sosSub = document.getElementById('sosBtnSub');
    const sosBadge = document.getElementById('sosAlertIdBadge');
    const activeControls = document.getElementById('activeAlertControls');

    if (activeAlert) {
      sosRing.classList.add('active-sos');
      sosSub.textContent = activeAlert.status === 'acknowledged' ? 'HELP RESPONDING' : 'SOS ACTIVE';
      sosBadge.textContent = `${activeAlert.alert_id} • ${activeAlert.status.toUpperCase()}`;
      activeControls.classList.remove('hidden');

      document.getElementById('activeAlertId').textContent = activeAlert.alert_id;
      document.getElementById('activeAlertTime').textContent = formatTime(activeAlert.created_at);
      document.getElementById('activeAlertTier').textContent = `Priority ${activeAlert.current_tier}`;

      const timerEl = document.getElementById('activeEscalationTimer');
      if (activeAlert.escalation_halted) {
        timerEl.textContent = 'Halted';
      } else if (activeAlert.next_escalation_at) {
        const rem = Math.max(0, Math.ceil((activeAlert.next_escalation_at - Date.now()) / 1000));
        timerEl.textContent = `${rem}s`;
      } else {
        timerEl.textContent = 'All notified';
      }
    } else {
      sosRing.classList.remove('active-sos');
      sosSub.textContent = 'TAP FOR EMERGENCY';
      sosBadge.textContent = 'NO ACTIVE ALERT';
      activeControls.classList.add('hidden');
    }

    document.getElementById('sosTimeoutSelect').value = String(state.settings.timeoutSeconds || 30);
    document.getElementById('telemetryModeToggle').value = state.settings.telemetryMode || 'simulation';

    const t = state.telemetry;
    document.getElementById('miniCoords').textContent = `${t.latitude.toFixed(4)}, ${t.longitude.toFixed(4)}`;
    document.getElementById('miniAccuracy').textContent = t.gpsLost
      ? 'GPS Signal Lost (Last Known)'
      : `Accuracy: ±${t.accuracy} m (${t.source === 'live-gps' ? 'Live' : 'Sim'})`;
    document.getElementById('miniBattery').textContent = `${t.battery}%`;
    document.getElementById('miniCharging').textContent = t.charging ? 'Charging' : 'Discharging';
    document.getElementById('miniLastUpdate').textContent = `Last updated: ${formatRelativeAge(t.timestamp)}`;
    document.getElementById('miniGoogleMapsLink').href = `https://maps.google.com/?q=${t.latitude},${t.longitude}`;

    renderResponderList(document.getElementById('miniResponderList'), state, activeAlert, contacts);

    const dispatchEl = document.getElementById('miniDispatchLog');
    const dispatches = activeAlert
      ? state.dispatchLog.filter((d) => d.alert_id === activeAlert.alert_id)
      : state.dispatchLog.slice(0, 5);
    document.getElementById('dispatchCountBadge').textContent = `${dispatches.length} sent`;

    if (dispatches.length === 0) {
      dispatchEl.innerHTML = '<p class="muted small">No emergency notifications dispatched yet.</p>';
    } else {
      dispatchEl.innerHTML = dispatches.slice(0, 8).map((d) => `
        <div class="dispatch-item">
          <div><strong>P${d.priority} → ${esc(d.contact_name)}</strong> <span class="muted small">(${esc(d.channel)})</span></div>
          <div class="muted small">${esc(d.message)} • ${formatTime(d.sent_at)}</div>
        </div>
      `).join('');
    }
  }

  function getAckBadgeHtml(status) {
    if (status === 'acknowledged') return '<span class="state-badge state-acknowledged">Acknowledged</span>';
    if (status === 'waiting') return '<span class="state-badge state-waiting">Waiting</span>';
    if (status === 'declined') return '<span class="state-badge state-declined">Declined</span>';
    return '<span class="state-badge state-not-notified">Not notified</span>';
  }

  function renderResponderList(container, state, activeAlert, contacts) {
    if (!container) return;
    if (contacts.length === 0) {
      container.innerHTML = '<p class="muted small">No trusted contacts added yet.</p>';
      return;
    }

    container.innerHTML = contacts.map((c) => {
      let status = 'not_notified';
      let subMeta = `Priority ${c.priority} • ${esc(c.relationship)}`;
      if (activeAlert) {
        const ack = state.tables.acknowledgments.find(
          (a) => a.alert_id === activeAlert.alert_id && a.contact_id === c.contact_id
        );
        if (ack) {
          status = ack.status;
          if (ack.responded_at) subMeta += ` • Responded ${formatTime(ack.responded_at)}`;
          else if (ack.notified_at) subMeta += ` • Notified ${formatTime(ack.notified_at)}`;
        }
      }
      if (!c.authorized) subMeta += ' • Location Revoked';

      return `
        <div class="responder-row">
          <div>
            <strong>${esc(c.name)}</strong>
            <span class="meta">${subMeta}</span>
          </div>
          ${getAckBadgeHtml(status)}
        </div>
      `;
    }).join('');
  }

  function renderTrackingView(state, activeAlert) {
    const t = state.telemetry;
    const isLive = state.settings.telemetryMode === 'live';

    document.getElementById('btnModeSim').className = `btn btn-sm ${!isLive ? 'btn-primary' : 'btn-secondary'}`;
    document.getElementById('btnModeLive').className = `btn btn-sm ${isLive ? 'btn-primary' : 'btn-secondary'}`;
    document.getElementById('gpsLostOverlay').classList.toggle('hidden', !t.gpsLost);

    document.getElementById('telLat').textContent = t.latitude.toFixed(6);
    document.getElementById('telLng').textContent = t.longitude.toFixed(6);
    document.getElementById('telAcc').textContent = `±${t.accuracy} m`;
    document.getElementById('telSource').textContent = t.source === 'live-gps' ? 'Browser Geolocation' : 'Simulation Stream';
    document.getElementById('telLocTime').textContent = formatTime(t.timestamp);
    document.getElementById('fullGoogleMapsLink').href = `https://maps.google.com/?q=${t.latitude},${t.longitude}`;
    document.getElementById('trailCount').textContent = String((t.trail || []).length);
    document.getElementById('lastTelemetryAge').textContent = formatRelativeAge(t.timestamp);

    const fill = document.getElementById('batteryBarFill');
    fill.style.width = `${t.battery}%`;
    fill.className = `battery-bar-fill ${t.battery <= 20 ? 'low' : t.battery <= 45 ? 'med' : ''}`;
    document.getElementById('telBatPct').textContent = `${t.battery}%`;
    document.getElementById('telCharging').textContent = t.charging ? 'Charging' : 'Not Charging';
    document.getElementById('telPowerWarn').textContent = t.battery <= 20 ? 'LOW BATTERY ALERT' : 'Normal';
    document.getElementById('telPowerWarn').className = t.battery <= 20 ? 'text-danger' : '';
    document.getElementById('telBatTime').textContent = formatTime(t.timestamp);

    const payload = {
      alert_id: activeAlert ? activeAlert.alert_id : null,
      latitude: t.latitude,
      longitude: t.longitude,
      accuracy: t.accuracy,
      battery: t.battery,
      charging: t.charging,
      gps_lost: t.gpsLost,
      timestamp: t.timestamp
    };
    document.getElementById('telemetryJsonPreview').textContent = JSON.stringify(payload, null, 2);

    MapView.initOrUpdate(t, Boolean(activeAlert));
  }

  function renderContactsView(contacts) {
    document.getElementById('contactsCountBadge').textContent = `${contacts.length} contacts`;
    const wrap = document.getElementById('contactsTableWrap');

    if (contacts.length === 0) {
      wrap.innerHTML = '<p class="muted">No trusted contacts yet. Add your first emergency contact on the left.</p>';
      return;
    }

    wrap.innerHTML = contacts.map((c) => `
      <div class="contact-item">
        <div style="display:flex;align-items:center;gap:0.75rem;">
          <span class="priority-pill">P${c.priority}</span>
          <div>
            <strong>${esc(c.name)}</strong>
            <div class="muted small">${esc(c.relationship)} • ${esc(c.channel)}</div>
            <div class="small ${c.authorized ? 'text-success' : 'text-danger'}">
              ${c.authorized ? 'Authorized for alerts & live GPS' : 'Access revoked (No GPS access)'}
            </div>
          </div>
        </div>
        <div class="btn-group">
          <button class="btn btn-xs btn-secondary" data-action="toggle-auth" data-id="${esc(c.contact_id)}">
            ${c.authorized ? 'Revoke' : 'Authorize'}
          </button>
          <button class="btn btn-xs btn-secondary" data-action="edit-contact" data-id="${esc(c.contact_id)}">Edit</button>
          <button class="btn btn-xs btn-outline-danger" data-action="delete-contact" data-id="${esc(c.contact_id)}">Delete</button>
        </div>
      </div>
    `).join('');
  }

  function renderResponderPortal(state, user, activeAlert, contacts) {
    const select = document.getElementById('responderActorSelect');
    const prevVal = selectedResponderContactId || select.value;

    select.innerHTML = contacts.map((c) => `
      <option value="${esc(c.contact_id)}">${esc(c.name)} (P${c.priority}${c.authorized ? '' : ' - Revoked'})</option>
    `).join('');

    if (contacts.some((c) => c.contact_id === prevVal)) {
      select.value = prevVal;
    } else if (contacts[0]) {
      select.value = contacts[0].contact_id;
    }
    selectedResponderContactId = select.value;

    const actor = contacts.find((c) => c.contact_id === selectedResponderContactId);
    const content = document.getElementById('responderContent');

    if (!actor) {
      content.innerHTML = '<p class="muted">Add at least one trusted contact to simulate the Responder Portal.</p>';
    } else if (!actor.authorized) {
      content.innerHTML = `
        <div class="responder-banner">
          <strong>Access Denied (403)</strong>
          <p class="small">Contact <strong>${esc(actor.name)}</strong> is not authorized to view shared emergency coordinates or acknowledge alerts.</p>
        </div>
      `;
    } else if (!activeAlert) {
      content.innerHTML = `
        <h3>Responder View: ${esc(actor.name)}</h3>
        <p class="muted">No active SOS emergency right now for <strong>${esc(user?.name || 'User')}</strong>. Trigger SOS from the SOS Console to test responder acknowledgment.</p>
      `;
    } else {
      const ack = state.tables.acknowledgments.find(
        (a) => a.alert_id === activeAlert.alert_id && a.contact_id === actor.contact_id
      );
      const isAcked = ack && ack.status === 'acknowledged';
      const t = state.telemetry;
      content.innerHTML = `
        <div class="responder-banner">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;">
            <strong>EMERGENCY SOS • ${esc(activeAlert.alert_id)}</strong>
            ${getAckBadgeHtml(ack ? ack.status : 'not_notified')}
          </div>
          <p class="small" style="margin:0.4rem 0 0;">
            <strong>${esc(activeAlert.user_name)}</strong> needs assistance. Last battery: <strong>${t.battery}%</strong> (${t.charging ? 'Charging' : 'Discharging'}).
          </p>
        </div>

        <div class="kv-list">
          <div class="kv-row"><span>Your Role</span><strong>${esc(actor.name)} (Priority ${actor.priority})</strong></div>
          <div class="kv-row"><span>Live Coordinates</span><strong class="mono">${t.latitude.toFixed(5)}, ${t.longitude.toFixed(5)}</strong></div>
          <div class="kv-row"><span>Medical / Notes</span><strong>${esc(user?.blood_group || 'None')} — ${esc(user?.emergency_notes || 'N/A')}</strong></div>
          <div class="kv-row"><span>Google Maps</span><a class="link-btn" target="_blank" rel="noopener noreferrer" href="https://maps.google.com/?q=${t.latitude},${t.longitude}">Open Live Pin ↗</a></div>
        </div>

        <div class="action-row">
          <button id="btnImResponding" class="btn btn-success" ${isAcked ? 'disabled' : ''}>
            ${isAcked ? 'You Acknowledged This Alert' : "I'm Responding"}
          </button>
          <button id="btnDeclineRespond" class="btn btn-outline-danger">Unable to Respond</button>
        </div>
      `;

      document.getElementById('btnImResponding')?.addEventListener('click', () => {
        const res = Escalation.acknowledgeAlert(actor.contact_id, 'acknowledged');
        if (!res.ok) showToast(res.error, 'danger');
      });
      document.getElementById('btnDeclineRespond')?.addEventListener('click', () => {
        const res = Escalation.acknowledgeAlert(actor.contact_id, 'declined');
        if (!res.ok) showToast(res.error, 'danger');
      });
    }

    const linksWrap = document.getElementById('responderShareLinks');
    const baseUrl = window.location.href.split('#')[0].split('?')[0];
    linksWrap.innerHTML = contacts.filter((c) => c.authorized).map((c) => {
      const shareUrl = `${baseUrl}?responderToken=${encodeURIComponent(c.access_token)}`;
      return `
        <div class="responder-row">
          <div>
            <strong>${esc(c.name)} (P${c.priority})</strong>
            <span class="meta mono">${esc(c.access_token)}</span>
          </div>
          <a class="btn btn-xs btn-secondary" href="${esc(shareUrl)}" target="_blank" rel="noopener noreferrer">Open Tab ↗</a>
        </div>
      `;
    }).join('') || '<p class="muted small">No authorized share links available.</p>';
  }

  function renderDashboardView(state, activeAlert, contacts) {
    document.getElementById('stoppingPolicySelect').value = state.settings.stoppingPolicy || 'any';
    document.getElementById('dashAlertId').textContent = activeAlert ? activeAlert.alert_id : '—';
    document.getElementById('dashStatus').textContent = activeAlert ? activeAlert.status.toUpperCase() : 'System Ready';
    document.getElementById('dashStage').textContent = activeAlert
      ? (activeAlert.escalation_halted ? 'Escalation Stopped' : `Tier ${activeAlert.current_tier}`)
      : 'Idle';
    document.getElementById('dashTotalAlerts').textContent = String(state.tables.emergency_alerts.length);

    renderResponderList(document.getElementById('dashResponderMatrix'), state, activeAlert, contacts);

    const timeline = document.getElementById('escalationTimeline');
    const logs = activeAlert
      ? state.tables.escalation_logs.filter((l) => l.alert_id === activeAlert.alert_id)
      : state.tables.escalation_logs.slice(0, 20);

    timeline.innerHTML = logs.length
      ? logs.map((l) => `
          <div class="timeline-item lvl-${esc(l.level)}">
            <div style="display:flex;justify-content:space-between;gap:0.5rem;">
              <strong>${esc(l.event_type)}</strong>
              <span class="muted small mono">${formatTime(l.created_at)}</span>
            </div>
            <div class="small">${esc(l.message)}</div>
          </div>
        `).join('')
      : '<p class="muted small">No escalation events recorded yet.</p>';

    const tbody = document.getElementById('historyTableBody');
    const alerts = state.tables.emergency_alerts;
    tbody.innerHTML = alerts.length
      ? alerts.map((a) => `
          <tr>
            <td class="mono">${esc(a.alert_id)}</td>
            <td><span class="badge">${esc(a.status.toUpperCase())}</span></td>
            <td class="mono small">${formatTime(a.created_at)}</td>
            <td class="mono small">${Number(a.latitude).toFixed(4)}, ${Number(a.longitude).toFixed(4)}</td>
            <td>${a.battery}%</td>
            <td>${esc(a.responded_by || 'None')}</td>
            <td>Priority ${a.peak_tier || 1}</td>
          </tr>
        `).join('')
      : '<tr><td colspan="7" class="muted">No SOS alerts triggered yet.</td></tr>';
  }

  function renderArchitectureView(state, user) {
    if (user) {
      document.getElementById('profName').value = user.name || '';
      document.getElementById('profPhone').value = user.phone || '';
      document.getElementById('profEmail').value = user.email || '';
      document.getElementById('profBlood').value = user.blood_group || '';
      document.getElementById('profNotes').value = user.emergency_notes || '';
    }

    document.getElementById('cfgBackendUrl').value = state.settings.backendUrl || '';
    document.getElementById('cfgSupabaseUrl').value = state.settings.supabaseUrl || '';
    document.getElementById('cfgSupabaseKey').value = state.settings.supabaseKey || '';

    const tableName = document.getElementById('dbInspectorSelect').value;
    const rows = state.tables[tableName] || [];
    document.getElementById('dbInspectorJson').textContent = JSON.stringify(rows.slice(0, 25), null, 2);
  }

  function render() {
    const state = Store.getState();
    const user = Store.getCurrentUser();
    const activeAlert = Store.getActiveAlert();
    const contacts = user ? Store.getUserContacts(user.user_id) : [];

    renderHeader(state, user, activeAlert);
    renderSosView(state, user, activeAlert, contacts);
    renderTrackingView(state, activeAlert);
    renderContactsView(contacts);
    renderResponderPortal(state, user, activeAlert, contacts);
    renderDashboardView(state, activeAlert, contacts);
    renderArchitectureView(state, user);
  }

  function bindEvents() {
    // Navigation
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });
    document.querySelectorAll('[data-goto]').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.goto));
    });
    document.getElementById('brandHomeBtn').addEventListener('click', () => switchView('sos'));

    // Auth UI
    document.getElementById('openAuthBtn').addEventListener('click', () => openAuthOverlay(true));
    document.getElementById('closeAuthOverlayBtn').addEventListener('click', closeAuthOverlay);
    document.getElementById('logoutBtn').addEventListener('click', () => {
      Store.mutate((s) => { s.sessionUserId = null; });
      openAuthOverlay(false);
    });

    document.querySelectorAll('[data-auth-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.authTab;
        document.getElementById('tabSignIn').classList.toggle('active', tab === 'signin');
        document.getElementById('tabSignUp').classList.toggle('active', tab === 'signup');
        document.getElementById('signInForm').classList.toggle('hidden', tab !== 'signin');
        document.getElementById('signUpForm').classList.toggle('hidden', tab !== 'signup');
      });
    });

    document.getElementById('demoLoginBtn').addEventListener('click', () => {
      Store.mutate((s) => {
        if (!s.tables.users.some((u) => u.user_id === Config.DEFAULT_DEMO_USER.user_id)) {
          s.tables.users.push({ ...Config.DEFAULT_DEMO_USER });
        }
        s.sessionUserId = Config.DEFAULT_DEMO_USER.user_id;
      });
      closeAuthOverlay();
      showToast('Signed in as Aarav Sharma (Demo User).', 'success');
    });

    document.getElementById('signInForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const email = document.getElementById('loginEmail').value.trim().toLowerCase();
      const password = document.getElementById('loginPassword').value;
      const found = Store.getState().tables.users.find(
        (u) => u.email.toLowerCase() === email && u.password_hash === password
      );
      if (!found) {
        showToast('Invalid email or password. Try Demo Quick-Login!', 'danger');
        return;
      }
      Store.mutate((s) => { s.sessionUserId = found.user_id; });
      closeAuthOverlay();
      showToast(`Welcome back, ${found.name}.`, 'success');
    });

    document.getElementById('signUpForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = document.getElementById('regName').value.trim();
      const phone = document.getElementById('regPhone').value.trim();
      const email = document.getElementById('regEmail').value.trim();
      const password = document.getElementById('regPassword').value;
      const blood = document.getElementById('regBlood').value.trim();
      const timeout = Number(document.getElementById('regTimeout').value);
      const notes = document.getElementById('regNotes').value.trim();

      const newUser = {
        user_id: `USER-${Date.now().toString().slice(-4)}`,
        name,
        phone,
        email,
        password_hash: password,
        blood_group: blood || 'Not specified',
        emergency_notes: notes || 'None',
        default_timeout_seconds: timeout,
        created_at: new Date().toISOString()
      };

      Store.mutate((s) => {
        s.tables.users.push(newUser);
        s.sessionUserId = newUser.user_id;
        s.settings.timeoutSeconds = timeout;
      });
      closeAuthOverlay();
      showToast(`Account created for ${name}. Remember to add Trusted Contacts!`, 'success');
      switchView('contacts');
    });

    // SOS Controls
    document.getElementById('sosTriggerBtn').addEventListener('click', () => {
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        Notification.requestPermission().catch(() => {});
      }
      const alert = Escalation.createAlert();
      if (alert) {
        showToast(`SOS ${alert.alert_id} activated! Priority 1 notified.`, 'danger');
      }
    });

    document.getElementById('resolveAlertBtn').addEventListener('click', () => Escalation.resolveAlert('resolved'));
    document.getElementById('cancelAlertBtn').addEventListener('click', () => Escalation.resolveAlert('cancelled'));
    document.getElementById('forceEscalateBtn').addEventListener('click', () => {
      const ok = Escalation.escalateAlert(true);
      if (!ok) showToast('No higher priority tier left or escalation already halted.', 'warn');
    });

    document.getElementById('sosTimeoutSelect').addEventListener('change', (e) => {
      Store.mutate((s) => { s.settings.timeoutSeconds = Number(e.target.value); });
      showToast(`Escalation timeout set to ${e.target.value}s.`, 'info');
    });

    document.getElementById('telemetryModeToggle').addEventListener('change', (e) => {
      Telemetry.setMode(e.target.value, showToast);
      showToast(`Telemetry switched to ${e.target.value} mode.`, 'info');
    });

    // Tracking Controls
    document.getElementById('btnModeSim').addEventListener('click', () => Telemetry.setMode('simulation', showToast));
    document.getElementById('btnModeLive').addEventListener('click', () => Telemetry.setMode('live', showToast));
    document.getElementById('pingLocationBtn').addEventListener('click', () => Telemetry.forceRefresh(showToast));

    document.getElementById('btnSimulateGpsLoss').addEventListener('click', () => {
      Store.mutate((s) => { s.telemetry.gpsLost = !s.telemetry.gpsLost; });
      const lost = Store.getState().telemetry.gpsLost;
      showToast(lost ? 'Simulated GPS signal loss enabled.' : 'GPS signal restored.', lost ? 'warn' : 'success');
    });

    document.getElementById('btnSimulateLowBattery').addEventListener('click', () => {
      Telemetry.recordTelemetryUpdate({ battery: 12, charging: false });
      showToast('Simulated low battery (12%) transmitted.', 'warn');
    });

    document.getElementById('toggleChargeSimBtn').addEventListener('click', () => {
      const next = !Store.getState().telemetry.charging;
      Telemetry.recordTelemetryUpdate({ charging: next });
    });

    // Contacts Form
    document.getElementById('contactForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const user = Store.getCurrentUser();
      if (!user) return openAuthOverlay(true);

      const editId = document.getElementById('contactEditId').value;
      const name = document.getElementById('contactName').value.trim();
      const relationship = document.getElementById('contactRelation').value;
      const priority = Number(document.getElementById('contactPriority').value);
      const channel = document.getElementById('contactChannel').value.trim();
      const authorized = document.getElementById('contactAuthorized').checked;

      Store.mutate((s) => {
        if (editId) {
          const existing = s.tables.trusted_contacts.find((c) => c.contact_id === editId);
          if (existing) {
            Object.assign(existing, { name, relationship, priority, channel, authorized });
          }
        } else {
          s.tables.trusted_contacts.push({
            contact_id: `CTC-${Date.now().toString().slice(-4)}`,
            user_id: user.user_id,
            name,
            relationship,
            channel,
            priority,
            authorized,
            access_token: `tok-${Math.random().toString(36).slice(2, 8)}`
          });
        }
      });

      document.getElementById('contactForm').reset();
      document.getElementById('contactEditId').value = '';
      document.getElementById('cancelEditContactBtn').classList.add('hidden');
      showToast(editId ? 'Contact updated.' : 'Trusted contact added.', 'success');
    });

    document.getElementById('cancelEditContactBtn').addEventListener('click', () => {
      document.getElementById('contactForm').reset();
      document.getElementById('contactEditId').value = '';
      document.getElementById('cancelEditContactBtn').classList.add('hidden');
    });

    document.getElementById('contactsTableWrap').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const id = btn.dataset.id;
      const action = btn.dataset.action;

      if (action === 'toggle-auth') {
        Store.mutate((s) => {
          const c = s.tables.trusted_contacts.find((item) => item.contact_id === id);
          if (c) c.authorized = !c.authorized;
        });
      } else if (action === 'delete-contact') {
        Store.mutate((s) => {
          s.tables.trusted_contacts = s.tables.trusted_contacts.filter((item) => item.contact_id !== id);
        });
      } else if (action === 'edit-contact') {
        const c = Store.getState().tables.trusted_contacts.find((item) => item.contact_id === id);
        if (!c) return;
        document.getElementById('contactEditId').value = c.contact_id;
        document.getElementById('contactName').value = c.name;
        document.getElementById('contactRelation').value = c.relationship;
        document.getElementById('contactPriority').value = String(c.priority);
        document.getElementById('contactChannel').value = c.channel;
        document.getElementById('contactAuthorized').checked = c.authorized;
        document.getElementById('cancelEditContactBtn').classList.remove('hidden');
      }
    });

    // Responder Portal Controls
    document.getElementById('responderActorSelect').addEventListener('change', (e) => {
      selectedResponderContactId = e.target.value;
      render();
    });

    document.getElementById('testUnauthorizedBtn').addEventListener('click', () => {
      const box = document.getElementById('unauthorizedTestResult');
      box.innerHTML = `
        <div class="responder-banner">
          <strong>403 Forbidden – Unauthorized Token</strong>
          <p class="small" style="margin:0.3rem 0 0;">Anonymous or non-authorized viewers cannot fetch GPS coordinates, battery level, or medical details.</p>
        </div>
      `;
    });

    // Dashboard Policy & History
    document.getElementById('stoppingPolicySelect').addEventListener('change', (e) => {
      Store.mutate((s) => { s.settings.stoppingPolicy = e.target.value; });
      showToast('Escalation stopping policy updated.', 'info');
    });

    document.getElementById('clearHistoryBtn').addEventListener('click', () => {
      Store.mutate((s) => {
        s.tables.emergency_alerts = s.tables.emergency_alerts.filter(
          (a) => a.status === 'active' || a.status === 'acknowledged'
        );
      });
      showToast('Resolved emergency history cleared.', 'info');
    });

    // Profile & Connector
    document.getElementById('profileForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const user = Store.getCurrentUser();
      if (!user) return;
      Store.mutate((s) => {
        const target = s.tables.users.find((u) => u.user_id === user.user_id);
        if (!target) return;
        target.name = document.getElementById('profName').value.trim();
        target.phone = document.getElementById('profPhone').value.trim();
        target.email = document.getElementById('profEmail').value.trim();
        target.blood_group = document.getElementById('profBlood').value.trim();
        target.emergency_notes = document.getElementById('profNotes').value.trim();
      });
      showToast('Emergency profile updated.', 'success');
    });

    document.getElementById('connectorForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const backendUrl = document.getElementById('cfgBackendUrl').value.trim();
      const supabaseUrl = document.getElementById('cfgSupabaseUrl').value.trim();
      const supabaseKey = document.getElementById('cfgSupabaseKey').value.trim();

      Store.mutate((s) => {
        s.settings.backendUrl = backendUrl;
        s.settings.supabaseUrl = supabaseUrl;
        s.settings.supabaseKey = supabaseKey;
      });

      const statusMsg = document.getElementById('connectorStatusMsg');
      if (backendUrl) {
        try {
          const res = await fetch(`${backendUrl.replace(/\/$/, '')}/api/health`);
          if (res.ok) {
            statusMsg.textContent = 'Connected to Node.js backend API.';
            showToast('Node.js backend health check passed!', 'success');
            return;
          }
        } catch {
          statusMsg.textContent = 'Backend unreachable; continuing smoothly in Local Engine mode.';
          showToast('Backend unreachable — running in Local Engine mode.', 'warn');
          return;
        }
      }
      statusMsg.textContent = 'Configuration saved.';
      showToast('Connector settings saved.', 'success');
    });

    document.getElementById('resetDemoDataBtn').addEventListener('click', () => {
      Store.resetAll();
      showToast('All demo data reset to defaults.', 'info');
    });

    document.getElementById('dbInspectorSelect').addEventListener('change', () => render());
  }

  function handleDeepLinks() {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('responderToken');
    if (token) {
      const state = Store.getState();
      if (!state.sessionUserId) {
        Store.mutate((s) => { s.sessionUserId = Config.DEFAULT_DEMO_USER.user_id; }, { broadcast: false });
      }
      const match = Store.getState().tables.trusted_contacts.find((c) => c.access_token === token);
      if (match) {
        selectedResponderContactId = match.contact_id;
        switchView('responder');
        showToast(`Opened Responder Portal as ${match.name}`, 'info');
      } else {
        switchView('responder');
        document.getElementById('responderContent').innerHTML = `
          <div class="responder-banner">
            <strong>Invalid or Expired Responder Link (403)</strong>
            <p class="small">This emergency token is not authorized.</p>
          </div>
        `;
      }
    }
  }

  function init() {
    bindEvents();
    Store.subscribe(() => render());
    Telemetry.init(showToast);
    Escalation.init(showToast);
    handleDeepLinks();

    if (!Store.getCurrentUser()) {
      openAuthOverlay(false);
    }

    render();
    setInterval(() => {
      if (Store.getActiveAlert()) {
        renderSosView(
          Store.getState(),
          Store.getCurrentUser(),
          Store.getActiveAlert(),
          Store.getUserContacts()
        );
      }
    }, 1000);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
