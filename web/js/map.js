(function () {
  let leafletMap = null;
  let marker = null;
  let accuracyCircle = null;
  let trailPolyline = null;
  let usingFallback = false;

  function renderRadarFallback(telemetry, isActive) {
    const el = document.getElementById('radarFallback');
    if (!el) return;
    el.classList.remove('hidden');
    document.getElementById('leafletMap')?.classList.add('hidden');

    const color = isActive ? '#ef4444' : '#3b82f6';
    const points = telemetry.trail || [];
    const baseLat = telemetry.latitude;
    const baseLng = telemetry.longitude;

    const svgPoints = points.map((p) => {
      const dx = (p.longitude - baseLng) * 18000;
      const dy = (baseLat - p.latitude) * 18000;
      const x = Math.max(20, Math.min(380, 200 + dx));
      const y = Math.max(20, Math.min(280, 150 + dy));
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');

    el.innerHTML = `
      <svg viewBox="0 0 400 300" style="width:100%;height:100%;background:#071022;display:block;">
        <defs>
          <pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse">
            <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#182744" stroke-width="1"/>
          </pattern>
        </defs>
        <rect width="400" height="300" fill="url(#grid)" />
        <circle cx="200" cy="150" r="115" fill="none" stroke="#1e3a5f" stroke-dasharray="4 4"/>
        <circle cx="200" cy="150" r="70" fill="none" stroke="#1e3a5f" stroke-dasharray="4 4"/>
        <circle cx="200" cy="150" r="32" fill="${color}" fill-opacity="0.14" stroke="${color}" stroke-opacity="0.5"/>
        ${svgPoints ? `<polyline points="${svgPoints}" fill="none" stroke="#60a5fa" stroke-width="2.2" stroke-linecap="round" />` : ''}
        <circle cx="200" cy="150" r="8" fill="${color}" stroke="#ffffff" stroke-width="2.5"/>
        <text x="14" y="24" fill="#94a3b8" font-size="11" font-family="monospace">TACTICAL RADAR VIEW (OFFLINE MAP FALLBACK)</text>
        <text x="14" y="286" fill="#cbd5e1" font-size="11" font-family="monospace">LAT ${telemetry.latitude.toFixed(5)} | LNG ${telemetry.longitude.toFixed(5)} | ACC ±${telemetry.accuracy}m</text>
      </svg>
    `;
  }

  function initOrUpdate(telemetry, isActive) {
    if (typeof window.L === 'undefined') {
      usingFallback = true;
      renderRadarFallback(telemetry, isActive);
      return;
    }

    if (usingFallback) return;

    const mapEl = document.getElementById('leafletMap');
    if (!mapEl) return;

    try {
      if (!leafletMap) {
        leafletMap = window.L.map(mapEl, { zoomControl: true }).setView(
          [telemetry.latitude, telemetry.longitude],
          15
        );

        const tiles = window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; OpenStreetMap contributors'
        });

        tiles.on('tileerror', () => {
          // If tiles fail offline, switch seamlessly to tactical radar fallback
          usingFallback = true;
          renderRadarFallback(telemetry, isActive);
        });
        tiles.addTo(leafletMap);

        marker = window.L.circleMarker([telemetry.latitude, telemetry.longitude], {
          radius: 9,
          color: '#ffffff',
          weight: 2.5,
          fillColor: isActive ? '#ef4444' : '#3b82f6',
          fillOpacity: 1
        }).addTo(leafletMap);

        accuracyCircle = window.L.circle([telemetry.latitude, telemetry.longitude], {
          radius: telemetry.accuracy || 15,
          color: isActive ? '#ef4444' : '#3b82f6',
          fillOpacity: 0.14,
          weight: 1
        }).addTo(leafletMap);

        trailPolyline = window.L.polyline([], {
          color: '#60a5fa',
          weight: 3,
          opacity: 0.85
        }).addTo(leafletMap);
      }

      const latLng = [telemetry.latitude, telemetry.longitude];
      marker.setLatLng(latLng);
      marker.setStyle({ fillColor: isActive ? '#ef4444' : '#3b82f6' });
      marker.bindPopup(
        `<strong>SafeConnect User</strong><br/>Lat: ${telemetry.latitude}<br/>Lng: ${telemetry.longitude}<br/>Battery: ${telemetry.battery}%`
      );

      accuracyCircle.setLatLng(latLng);
      accuracyCircle.setRadius(telemetry.accuracy || 15);
      accuracyCircle.setStyle({ color: isActive ? '#ef4444' : '#3b82f6' });

      const latLngTrail = (telemetry.trail || []).map((p) => [p.latitude, p.longitude]);
      trailPolyline.setLatLngs(latLngTrail);
      leafletMap.panTo(latLng, { animate: true });
    } catch {
      usingFallback = true;
      renderRadarFallback(telemetry, isActive);
    }
  }

  function invalidateSize() {
    if (leafletMap && !usingFallback) {
      setTimeout(() => leafletMap.invalidateSize(), 120);
    }
  }

  window.SafeConnectMap = {
    initOrUpdate,
    invalidateSize
  };
})();
