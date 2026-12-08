process.env.NODE_ENV = 'test';
process.env.OWNER_PIN = '9999';
process.env.STAFF_PIN = '1234';
process.env.APP_TZ = 'Asia/Manila';

const request = require('supertest');
const { createDatabase } = require('../src/db');
const { createApp } = require('../src/app');

const STAFF = { 'x-staff-pin': '1234' };
const OWNER = { 'x-staff-pin': '9999' };

let db;
let app;
let clock;

// 2026-11-24 10:30 AM in Manila
const START = new Date('2026-11-24T02:30:00Z');

function advance(minutes) {
  clock = new Date(clock.getTime() + minutes * 60 * 1000);
}

beforeEach(async () => {
  db = await createDatabase(':memory:');
  clock = new Date(START);
  app = createApp({ db, now: () => clock });
});

afterEach(() => db.close());

function register(body = {}) {
  return request(app)
    .post('/api/members')
    .set(STAFF)
    .send({ full_name: 'Juan Dela Cruz', phone: '09171234567', plan: 'monthly', ...body });
}

describe('public routes', () => {
  test('health and plans need no PIN', async () => {
    await request(app).get('/api/health').expect(200, { ok: true });
    await request(app).get('/api/config').expect(200, { timeZone: 'Asia/Manila' });
    const res = await request(app).get('/api/plans').expect(200);
    expect(res.body.plans.map((p) => p.code)).toEqual(['daily', 'monthly', 'annual']);
  });

  test('member card and QR image', async () => {
    await register();
    const card = await request(app).get('/api/card/GYM-0001').expect(200);
    expect(card.body).toMatchObject({ full_name: 'Juan Dela Cruz', status: 'active', expiry_date: '2026-12-23' });
    expect(card.body.phone).toBeUndefined();

    const qr = await request(app).get('/api/card/GYM-0001/qr.png').expect(200);
    expect(qr.headers['content-type']).toBe('image/png');
    await request(app).get('/api/card/GYM-0099').expect(404);
  });

  test('unknown API route returns JSON 404', async () => {
    const res = await request(app).get('/api/nope').expect(404);
    expect(res.body.error).toMatch(/not found/i);
  });
});

describe('auth middleware', () => {
  test('login returns the role for each PIN', async () => {
    await request(app).post('/api/auth/login').send({ pin: '1234' }).expect(200, { role: 'staff' });
    await request(app).post('/api/auth/login').send({ pin: '9999' }).expect(200, { role: 'owner' });
    await request(app).post('/api/auth/login').send({ pin: '0000' }).expect(401);
  });

  test('protected routes reject missing or wrong PIN', async () => {
    await request(app).get('/api/members').expect(401);
    await request(app).get('/api/members').set({ 'x-staff-pin': 'bad' }).expect(401);
  });

  test('staff cannot see payments or delete members', async () => {
    await register();
    await request(app).get('/api/payments').set(STAFF).expect(403);
    await request(app).delete('/api/members/1').set(STAFF).expect(403);
  });
});

describe('members and payments', () => {
  test('registers a member with first payment and computed expiry', async () => {
    const res = await register().expect(201);
    expect(res.body.member).toMatchObject({
      id: 1, member_code: 'GYM-0001', status: 'active', current_plan: 'monthly', expiry_date: '2026-12-23', days_left: 29,
    });
    expect(res.body.payment).toMatchObject({ amount: 1200, start_date: '2026-11-24', method: 'cash' });
  });

  test('registers a member without a plan (status none)', async () => {
    const res = await register({ plan: undefined }).expect(201);
    expect(res.body.member.status).toBe('none');
    expect(res.body.payment).toBeNull();
  });

  test('validation errors return 400', async () => {
    let res = await register({ full_name: '' }).expect(400);
    expect(res.body.error).toBe('Full name is required');
    res = await register({ plan: 'weekly' }).expect(400);
    expect(res.body.error).toMatch(/Plan must be one of/);
    res = await register({ email: 'not-an-email' }).expect(400);
    expect(res.body.error).toBe('Email address is not valid');
    res = await register({ amount: -5 }).expect(400);
    expect(res.body.error).toMatch(/at least 0/);
  });

  test('bad JSON body returns 400', async () => {
    const res = await request(app).post('/api/members').set(STAFF)
      .set('Content-Type', 'application/json').send('{bad').expect(400);
    expect(res.body.error).toMatch(/JSON/);
  });

  test('renewing an active member extends from the current expiry', async () => {
    await register();
    const res = await request(app).post('/api/members/1/payments').set(STAFF)
      .send({ plan: 'monthly', method: 'gcash' }).expect(201);
    expect(res.body.payment).toMatchObject({ start_date: '2026-12-24', expiry_date: '2027-01-23', method: 'gcash' });
    expect(res.body.member.expiry_date).toBe('2027-01-23');
  });

  test('renewing an expired member starts today', async () => {
    await register({ plan: 'daily' });
    clock = new Date('2026-12-01T02:00:00Z');
    const res = await request(app).post('/api/members/1/payments').set(STAFF)
      .send({ plan: 'annual' }).expect(201);
    expect(res.body.payment).toMatchObject({ start_date: '2026-12-01', expiry_date: '2027-11-30', amount: 12000 });
  });

  test('list, search, filter, update and get details', async () => {
    await register();
    await register({ full_name: 'Maria Santos', plan: undefined });
    let res = await request(app).get('/api/members').set(STAFF).expect(200);
    expect(res.body.count).toBe(2);
    res = await request(app).get('/api/members?q=maria').set(STAFF).expect(200);
    expect(res.body.members.map((m) => m.full_name)).toEqual(['Maria Santos']);
    res = await request(app).get('/api/members?status=active').set(STAFF).expect(200);
    expect(res.body.members.map((m) => m.full_name)).toEqual(['Juan Dela Cruz']);

    res = await request(app).put('/api/members/2').set(STAFF)
      .send({ full_name: 'Maria S. Reyes', email: 'maria@example.com' }).expect(200);
    expect(res.body.member).toMatchObject({ full_name: 'Maria S. Reyes', email: 'maria@example.com' });

    res = await request(app).get('/api/members/1').set(STAFF).expect(200);
    expect(res.body.payments).toHaveLength(1);
    await request(app).get('/api/members/42').set(STAFF).expect(404);
    await request(app).get('/api/members/abc').set(STAFF).expect(400);
  });

  test('owner deletes a member with their history', async () => {
    await register();
    await request(app).post('/api/checkins').set(STAFF).send({ code: 'GYM-0001' }).expect(201);
    await request(app).delete('/api/members/1').set(OWNER).expect(200);
    expect(db.get('SELECT COUNT(*) AS n FROM checkins').n).toBe(0);
    expect(db.get('SELECT COUNT(*) AS n FROM payments').n).toBe(0);
  });

  test('owner sees payment report with totals', async () => {
    await register();
    await register({ full_name: 'Ana Garcia', plan: 'daily', amount: 80 });
    const res = await request(app).get('/api/payments').set(OWNER).expect(200);
    expect(res.body).toMatchObject({ from: '2026-11-01', to: '2026-11-24', count: 2, total: 1280 });
    expect(res.body.byPlan).toEqual({ monthly: 1200, daily: 80 });
    await request(app).get('/api/payments?from=2026-13-01').set(OWNER).expect(400);
  });
});

describe('check-ins', () => {
  test('active member checks in by code, number or QR text', async () => {
    await register();
    let res = await request(app).post('/api/checkins').set(STAFF)
      .send({ code: 'gym-0001', method: 'qr' }).expect(201);
    expect(res.body).toMatchObject({ allowed: true, duplicate: false, warning: null });
    expect(res.body.checkin).toMatchObject({ local_date: '2026-11-24', local_hour: 10, method: 'qr' });

    advance(60 * 8);
    res = await request(app).post('/api/checkins').set(STAFF).send({ code: '1' }).expect(201);
    expect(res.body.checkin.local_hour).toBe(18);
  });

  test('scanning twice within 30 minutes is not counted twice', async () => {
    await register();
    await request(app).post('/api/checkins').set(STAFF).send({ code: 'GYM-0001' }).expect(201);
    advance(10);
    const res = await request(app).post('/api/checkins').set(STAFF).send({ code: 'GYM-0001' }).expect(200);
    expect(res.body.duplicate).toBe(true);
    expect(db.get('SELECT COUNT(*) AS n FROM checkins').n).toBe(1);
  });

  test('expired member is blocked with an alert', async () => {
    await register({ plan: 'daily' });
    clock = new Date('2026-11-25T02:00:00Z');
    const res = await request(app).post('/api/checkins').set(STAFF).send({ code: 'GYM-0001' }).expect(403);
    expect(res.body.allowed).toBe(false);
    expect(res.body.alert).toBe('Membership expired on 2026-11-24. Please renew before entering.');
  });

  test('member without a plan is blocked', async () => {
    await register({ plan: undefined });
    const res = await request(app).post('/api/checkins').set(STAFF).send({ code: 'GYM-0001' }).expect(403);
    expect(res.body.alert).toMatch(/no paid plan/);
  });

  test('expiring member gets in with a renewal warning', async () => {
    await register({ plan: 'daily' });
    const res = await request(app).post('/api/checkins').set(STAFF).send({ code: 'GYM-0001' }).expect(201);
    expect(res.body.warning).toMatch(/ends in 0 day/);
  });

  test('unknown member returns 404, missing code returns 400', async () => {
    await request(app).post('/api/checkins').set(STAFF).send({ code: 'GYM-0404' }).expect(404);
    await request(app).post('/api/checkins').set(STAFF).send({ code: 'hello' }).expect(404);
    await request(app).post('/api/checkins').set(STAFF).send({}).expect(400);
  });

  test('lists check-ins for a day', async () => {
    await register();
    await request(app).post('/api/checkins').set(STAFF).send({ code: 'GYM-0001' }).expect(201);
    let res = await request(app).get('/api/checkins').set(STAFF).expect(200);
    expect(res.body).toMatchObject({ date: '2026-11-24', count: 1 });
    expect(res.body.checkins[0].full_name).toBe('Juan Dela Cruz');
    res = await request(app).get('/api/checkins?date=2026-11-23').set(STAFF).expect(200);
    expect(res.body.count).toBe(0);
    await request(app).get('/api/checkins?date=yesterday').set(STAFF).expect(400);
  });
});

describe('dashboard stats', () => {
  beforeEach(async () => {
    await register({ full_name: 'Active Annie', plan: 'annual' });
    await register({ full_name: 'Soon Sam', plan: 'daily' });
    await register({ full_name: 'No Plan Nora', plan: undefined });
    // Old daily pass member, expired: create with a past clock
    clock = new Date('2026-11-01T02:00:00Z');
    await register({ full_name: 'Expired Ed', plan: 'daily' });
    clock = new Date(START);
  });

  test('summary counts statuses; revenue only for the owner', async () => {
    await request(app).post('/api/checkins').set(STAFF).send({ code: '1' }).expect(201);
    let res = await request(app).get('/api/stats/summary').set(STAFF).expect(200);
    expect(res.body).toMatchObject({
      totalMembers: 4, active: 1, expiring: 1, expired: 1, none: 1, checkinsToday: 1,
    });
    expect(res.body.revenueThisMonth).toBeUndefined();
    res = await request(app).get('/api/stats/summary').set(OWNER).expect(200);
    expect(res.body.revenueThisMonth).toBe(12000 + 100 + 100);
  });

  test('alerts list expired and expiring members', async () => {
    const res = await request(app).get('/api/stats/alerts').set(STAFF).expect(200);
    expect(res.body.expired.map((m) => m.full_name)).toEqual(['Expired Ed']);
    expect(res.body.expiring.map((m) => m.full_name)).toEqual(['Soon Sam']);
  });

  test('peak hours groups check-ins by hour', async () => {
    await request(app).post('/api/checkins').set(STAFF).send({ code: '1' }).expect(201); // 10 AM
    advance(60 * 8);
    await request(app).post('/api/checkins').set(STAFF).send({ code: '1' }).expect(201); // 6 PM
    await request(app).post('/api/checkins').set(STAFF).send({ code: '2' }).expect(201); // 6 PM

    const res = await request(app).get('/api/stats/peak-hours?days=7').set(STAFF).expect(200);
    expect(res.body.labels).toHaveLength(24);
    expect(res.body.totals[10]).toBe(1);
    expect(res.body.totals[18]).toBe(2);
    expect(res.body.today[18]).toBe(2);
    expect(res.body.peakHour).toBe(18);
    expect(res.body.peakLabel).toBe('6 PM - 7 PM');
    expect(res.body.averages[18]).toBe(0.3);
    await request(app).get('/api/stats/peak-hours?days=0').set(STAFF).expect(400);
  });
});

describe('frontend', () => {
  test('serves the dashboard and check-in pages', async () => {
    const res = await request(app).get('/').expect(200);
    expect(res.text).toMatch(/Gym/);
    await request(app).get('/checkin').expect(200);
    await request(app).get('/missing-page').expect(404);
  });
});
