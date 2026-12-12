(function () {
  const Store = window.SafeConnectStore;

  let simTimer = null;
  let geoWatchId = null;
  let batteryRef = null;

  function recordTelemetryUpdate({ latitude, longitude, accuracy, battery, charging, source }) {
    const now = new Date().toISOString();
    const activeAlert = Store.getActiveAlert();

    Store.mutate((s) => {
      if (typeof latitude === 'number' && typeof longitude === 'number' && !s.telemetry.gpsLost) {
        s.telemetry.latitude = Number(latitude.toFixed(6));
        s.telemetry.longitude = Number(longitude.toFixed(6));
        s.telemetry.accuracy = Math.round(accuracy || 10);

        const lastPoint = s.telemetry.trail[s.telemetry.trail.length - 1];
        if (!lastPoint || Math.abs(lastPoint.latitude - s.telemetry.latitude) > 0.00003 || Math.abs(lastPoint.longitude - s.telemetry.longitude) > 0.00003) {
          s.telemetry.trail.push({ latitude: s.telemetry.latitude, longitude: s.telemetry.longitude });
          if (s.telemetry.trail.length > 40) s.telemetry.trail.shift();
        }
      }

      if (typeof battery === 'number') {
        s.telemetry.battery = Math.max(0, Math.min(100, Math.round(battery)));
      }
      if (typeof charging === 'boolean') {
        s.telemetry.charging = charging;
      }
      if (source) {
        s.telemetry.source = source;
      }
      s.telemetry.timestamp = now;

      if (activeAlert) {
        if (!s.telemetry.gpsLost) {
          const locRow = {
            id: `LOC-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
            alert_id: activeAlert.alert_id,
            latitude: s.telemetry.latitude,
            longitude: s.telemetry.longitude,
            accuracy: s.telemetry.accuracy,
            recorded_at: now
          };
          s.tables.location_updates.unshift(locRow);
          if (s.tables.location_updates.length > 100) s.tables.location_updates.pop();
          activeAlert.latitude = s.telemetry.latitude;
          activeAlert.longitude = s.telemetry.longitude;
          Store.syncSupabaseInsert('location_updates', locRow);
        }

        const batRow = {
          id: `BAT-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
          alert_id: activeAlert.alert_id,
          battery_percentage: s.telemetry.battery,
          charging: s.telemetry.charging,
          recorded_at: now
        };
        s.tables.battery_updates.unshift(batRow);
        if (s.tables.battery_updates.length > 100) s.tables.battery_updates.pop();
        activeAlert.battery = s.telemetry.battery;
        Store.syncSupabaseInsert('battery_updates', batRow);
      }
    });
  }

  function startSimulationLoop() {
    stopWatchers();
    simTimer = setInterval(() => {
      const s = Store.getState();
      if (s.settings.telemetryMode !== 'simulation') return;

      const activeAlert = Store.getActiveAlert();
      const stepScale = activeAlert ? 0.00035 : 0.00008;
      const newLat = s.telemetry.latitude + (Math.random() - 0.42) * stepScale;
      const newLng = s.telemetry.longitude + (Math.random() - 0.42) * stepScale;

      let nextBattery = s.telemetry.battery;
      if (s.telemetry.charging) {
        nextBattery = Math.min(100, nextBattery + (Math.random() > 0.5 ? 1 : 0));
      } else if (activeAlert && Math.random() > 0.65) {
        nextBattery = Math.max(1, nextBattery - 1);
      }

      recordTelemetryUpdate({
        latitude: newLat,
        longitude: newLng,
        accuracy: 8 + Math.floor(Math.random() * 14),
        battery: nextBattery,
        charging: s.telemetry.charging,
        source: 'simulation'
      });
    }, 3500);
  }

  function startLiveDeviceWatch(onNotice) {
    stopWatchers();

    if ('geolocation' in navigator) {
      geoWatchId = navigator.geolocation.watchPosition(
        (pos) => {
          recordTelemetryUpdate({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
            source: 'live-gps'
          });
        },
        (err) => {
          if (onNotice) {
            onNotice(`Live GPS unavailable (${err.message}). Keeping last coordinates.`, 'warn');
          }
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 }
      );
    } else if (onNotice) {
      onNotice('Browser Geolocation API not supported in this browser.', 'warn');
    }

    if ('getBattery' in navigator) {
      navigator.getBattery().then((bat) => {
        batteryRef = bat;
        const pushBat = () => {
          recordTelemetryUpdate({
            battery: bat.level * 100,
            charging: bat.charging,
            source: 'live-device'
          });
        };
        pushBat();
        bat.onlevelchange = pushBat;
        bat.onchargingchange = pushBat;
      }).catch(() => {});
    } else if (onNotice) {
      onNotice('Web Battery API is restricted by this browser; battery value retains simulation fallback.', 'warn');
    }
  }

  function stopWatchers() {
    if (simTimer) {
      clearInterval(simTimer);
      simTimer = null;
    }
    if (geoWatchId !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(geoWatchId);
      geoWatchId = null;
    }
    if (batteryRef) {
      batteryRef.onlevelchange = null;
      batteryRef.onchargingchange = null;
      batteryRef = null;
    }
  }

  function setMode(mode, onNotice) {
    Store.mutate((s) => {
      s.settings.telemetryMode = mode;
      s.telemetry.source = mode === 'live' ? 'live-gps' : 'simulation';
    });
    if (mode === 'live') {
      startLiveDeviceWatch(onNotice);
    } else {
      startSimulationLoop();
    }
  }

  function forceRefresh(onNotice) {
    const s = Store.getState();
    if (s.settings.telemetryMode === 'live' && 'geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          recordTelemetryUpdate({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
            source: 'live-gps'
          });
          if (onNotice) onNotice('Live GPS coordinate refreshed.', 'success');
        },
        (err) => {
          if (onNotice) onNotice(`Live GPS refresh failed: ${err.message}`, 'warn');
        }
      );
    } else {
      recordTelemetryUpdate({
        latitude: s.telemetry.latitude + (Math.random() - 0.5) * 0.0005,
        longitude: s.telemetry.longitude + (Math.random() - 0.5) * 0.0005,
        accuracy: 10 + Math.floor(Math.random() * 8),
        source: 'simulation'
      });
      if (onNotice) onNotice('Simulated telemetry ping recorded.', 'success');
    }
  }

  window.SafeConnectTelemetry = {
    init: (onNotice) => {
      const mode = Store.getState().settings.telemetryMode;
      setMode(mode, onNotice);
    },
    setMode,
    forceRefresh,
    recordTelemetryUpdate
  };
})();
