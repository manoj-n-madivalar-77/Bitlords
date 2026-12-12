# SafeConnect – Emergency Coordination System

> **Safety Notice:** SafeConnect is an **illustrative demo prototype** for emergency coordination workflows. It uses **simulated alerts** and is **not** connected to real emergency services (911/112) or live SMS gateways unless explicitly configured.

## Project Overview

SafeConnect enables a user to trigger a one-tap SOS emergency alert that:
1. Generates a unique emergency alert ID (e.g., `SC-1024`) and timestamp.
2. Captures **Live** (browser Geolocation & Battery API) or **Simulated** GPS coordinates and battery status.
3. Notifies authorized **Trusted Contacts** by priority tier (`Priority 1` → `Priority 2` → `Priority 3`).
4. Tracks **Responder Acknowledgments** ("I'm responding") in real time across tabs/sessions.
5. Runs **Automatic Escalation** on a configurable timeout (e.g. `30s` demo / `60s` standard) and halts escalation according to policy once acknowledged or resolved.
6. Provides an **Emergency Coordination Dashboard**, **Live Map**, **Audit Timeline**, **Supabase Sync Connector**, and a **Node.js + Express backend**.

## Folder Structure

```text
SafeConnect/
├── web/                        # Zero-build, instant-run responsive web application
│   ├── index.html              # Main application shell & 6-module UI
│   ├── styles.css              # Modern dark/light tactical emergency theme
│   └── js/
│       ├── config.js           # Demo defaults, Supabase optional config, constants
│       ├── store.js            # Persistent state, BroadcastChannel sync, DB schema mirror
│       ├── telemetry.js        # Live GPS & Battery APIs + Simulation mode generator
│       ├── escalation.js       # Escalation engine, timer, deduplication & stopping rules
│       ├── map.js              # Interactive Leaflet map + offline tactical radar fallback
│       └── app.js              # UI controllers for Auth, SOS, Contacts, Responder & Dashboard
├── backend/                    # Node.js + Express REST API & background escalation scheduler
│   ├── package.json
│   ├── server.js               # Express entry point & persistent scheduler loop
│   ├── alerts.js               # createAlert, getLocation, updateBattery, notifyContacts, acknowledgeAlert, resolveAlert
│   ├── escalation.js           # escalateAlert & duplicate-safe timeout scheduler
│   └── database.js             # Supabase client + in-memory JSON fallback adapter
├── supabase/
│   └── schema.sql              # PostgreSQL schema (users, trusted_contacts, emergency_alerts, location_updates, battery_updates, acknowledgments, escalation_logs) + RLS policies
├── start-website.ps1           # One-click PowerShell local web server launcher (Windows)
└── README.md
```

## Quick Start (Instant Website — No Node.js Required)

1. Open `web/index.html` directly in Chrome, Edge, or Firefox **or** run `./start-website.ps1` in PowerShell to serve it on `http://localhost:8080` (recommended for Browser Geolocation & Web Notifications permissions).
2. Click **Demo Quick-Login** (or create a new account) to load the pre-configured demo profile and 3 trusted contacts (`Mom` - Priority 1, `Friend` - Priority 2, `Brother` - Priority 3).
3. Press the red **SOS** button on the **SOS Console** tab.
4. Watch **Live/Simulated GPS & Battery** stream updates, observe the **Escalation Countdown**, and switch to the **Responder Portal** tab (or open a second browser tab via the generated responder link) to click **"I'm Responding"**.

## Optional: Running the Node.js + Supabase Backend

If you have Node.js (v18+) installed and a Supabase project:
1. Run `supabase/schema.sql` inside your Supabase SQL Editor.
2. In `backend/`, copy `.env.example` to `.env` and fill in `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.
3. Run `npm install` and `npm start` inside `backend/`.
4. In the SafeConnect website **Settings / Architecture** tab, set the Backend API URL to `http://localhost:4000` to switch from local browser engine to server-backed escalation.
