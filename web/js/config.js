window.SafeConnectConfig = {
  STORAGE_KEY: 'safeconnect_db_v1',
  CHANNEL_NAME: 'safeconnect_realtime_sync',
  DEFAULT_COORDS: {
    latitude: 15.3647,
    longitude: 75.1240,
    accuracy: 12
  },
  DEFAULT_DEMO_USER: {
    user_id: 'USER-01',
    name: 'Aarav Sharma',
    email: 'aarav@safeconnect.demo',
    password_hash: 'demo1234',
    phone: '+91 98765 43210',
    blood_group: 'O+ | No known allergies',
    emergency_notes: 'Travelling solo. Contact Mom first if unreachable.',
    default_timeout_seconds: 30,
    created_at: '2026-12-12T10:00:00.000Z'
  },
  DEFAULT_CONTACTS: [
    {
      contact_id: 'CTC-101',
      user_id: 'USER-01',
      name: 'Mom (Kavita Sharma)',
      relationship: 'Family member',
      channel: '+91 98200 11223',
      priority: 1,
      authorized: true,
      access_token: 'tok-mom-9182'
    },
    {
      contact_id: 'CTC-102',
      user_id: 'USER-01',
      name: 'Priya (Friend)',
      relationship: 'Friend',
      channel: 'priya.nair@example.com',
      priority: 2,
      authorized: true,
      access_token: 'tok-priya-4410'
    },
    {
      contact_id: 'CTC-103',
      user_id: 'USER-01',
      name: 'Rohan (Brother)',
      relationship: 'Emergency contact',
      channel: '+91 98111 77889',
      priority: 3,
      authorized: true,
      access_token: 'tok-rohan-7731'
    }
  ]
};
