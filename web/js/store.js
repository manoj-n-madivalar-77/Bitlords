(function () {
  const { STORAGE_KEY, CHANNEL_NAME, DEFAULT_DEMO_USER, DEFAULT_CONTACTS, DEFAULT_COORDS } = window.SafeConnectConfig;

  const listeners = new Set();
  const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL_NAME) : null;

  function createInitialState() {
    return {
      sessionUserId: null,
      nextAlertSeq: 1024,
      settings: {
        telemetryMode: 'simulation',
        timeoutSeconds: 30,
        stoppingPolicy: 'any',
        backendUrl: '',
        supabaseUrl: '',
        supabaseKey: ''
      },
      telemetry: {
        latitude: DEFAULT_COORDS.latitude,
        longitude: DEFAULT_COORDS.longitude,
        accuracy: DEFAULT_COORDS.accuracy,
        battery: 78,
        charging: false,
        gpsLost: false,
        source: 'simulation',
        timestamp: new Date().toISOString(),
        trail: [{ latitude: DEFAULT_COORDS.latitude, longitude: DEFAULT_COORDS.longitude }]
      },
      dispatchLog: [],
      tables: {
        users: [{ ...DEFAULT_DEMO_USER }],
        trusted_contacts: DEFAULT_CONTACTS.map((c) => ({ ...c })),
        emergency_alerts: [],
        location_updates: [],
        battery_updates: [],
        acknowledgments: [],
        escalation_logs: []
      }
    };
  }

  let state = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createInitialState();
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.tables) return createInitialState();
      return parsed;
    } catch (err) {
      console.warn('Failed to load SafeConnect state, resetting:', err);
      return createInitialState();
    }
  }

  function persist(broadcast = true) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      if (broadcast && channel) {
        channel.postMessage({ type: 'STATE_UPDATED', ts: Date.now() });
      }
    } catch (err) {
      console.warn('Persistence failed:', err);
    }
  }

  function notify() {
    listeners.forEach((fn) => {
      try {
        fn(state);
      } catch (err) {
        console.error('Store subscriber error:', err);
      }
    });
  }

  if (channel) {
    channel.onmessage = (ev) => {
      if (ev.data && ev.data.type === 'STATE_UPDATED') {
        state = loadState();
        notify();
      }
    };
  }

  window.addEventListener('storage', (ev) => {
    if (ev.key === STORAGE_KEY) {
      state = loadState();
      notify();
    }
  });

  async function syncRemote(endpoint, method, body) {
    const backendUrl = (state.settings.backendUrl || '').trim().replace(/\/$/, '');
    if (!backendUrl) return null;
    try {
      const res = await fetch(`${backendUrl}${endpoint}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  async function syncSupabaseInsert(table, row) {
    const url = (state.settings.supabaseUrl || '').trim().replace(/\/$/, '');
    const key = (state.settings.supabaseKey || '').trim();
    if (!url || !key) return;
    try {
      await fetch(`${url}/rest/v1/${table}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: key,
          Authorization: `Bearer ${key}`,
          Prefer: 'return=minimal'
        },
        body: JSON.stringify(row)
      });
    } catch {
      // Optional sync failure never blocks emergency UI
    }
  }

  window.SafeConnectStore = {
    getState: () => state,
    subscribe: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    mutate: (mutator, { broadcast = true } = {}) => {
      mutator(state);
      persist(broadcast);
      notify();
    },
    resetAll: () => {
      state = createInitialState();
      state.sessionUserId = DEFAULT_DEMO_USER.user_id;
      persist(true);
      notify();
    },
    getCurrentUser: () => {
      if (!state.sessionUserId) return null;
      return state.tables.users.find((u) => u.user_id === state.sessionUserId) || null;
    },
    getUserContacts: (userId = state.sessionUserId) => {
      return state.tables.trusted_contacts
        .filter((c) => c.user_id === userId)
        .sort((a, b) => a.priority - b.priority);
    },
    getActiveAlert: () => {
      return state.tables.emergency_alerts.find(
        (a) => a.status === 'active' || a.status === 'acknowledged'
      ) || null;
    },
    syncRemote,
    syncSupabaseInsert
  };
})();
