const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const supabase = supabaseUrl && supabaseKey
  ? createClient(supabaseUrl, supabaseKey)
  : null;

// In-memory store allows immediate local testing without Supabase credentials
const memory = {
  nextSeq: 1024,
  users: [
    {
      user_id: 'USER-01',
      name: 'Aarav Sharma',
      email: 'aarav@safeconnect.demo',
      phone: '+91 98765 43210'
    }
  ],
  trusted_contacts: [
    { contact_id: 'CTC-101', user_id: 'USER-01', name: 'Mom', relationship: 'Family member', channel: '+91 98200 11223', priority: 1, authorized: true },
    { contact_id: 'CTC-102', user_id: 'USER-01', name: 'Priya', relationship: 'Friend', channel: 'priya@example.com', priority: 2, authorized: true },
    { contact_id: 'CTC-103', user_id: 'USER-01', name: 'Rohan', relationship: 'Emergency contact', channel: '+91 98111 77889', priority: 3, authorized: true }
  ],
  emergency_alerts: [],
  location_updates: [],
  battery_updates: [],
  acknowledgments: [],
  escalation_logs: []
};

module.exports = {
  supabase,
  memory,
  isSupabaseEnabled: Boolean(supabase)
};
