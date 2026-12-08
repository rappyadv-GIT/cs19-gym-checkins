const {
  computeExpiry, computeRenewalStart, getStatus, canCheckIn, formatMemberCode, getPlan,
} = require('../src/services/membership');
const {
  addDays, addMonths, diffDays, isValidDateStr, localParts,
} = require('../src/utils/dates');

describe('date helpers', () => {
  test('addDays crosses month and year boundaries', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  test('addMonths clamps to the end of short months', () => {
    expect(addMonths('2026-01-31', 1)).toEqual({ date: '2026-02-28', clamped: true });
    expect(addMonths('2028-01-31', 1)).toEqual({ date: '2028-02-29', clamped: true });
    expect(addMonths('2026-11-15', 2)).toEqual({ date: '2027-01-15', clamped: false });
  });

  test('diffDays counts whole days', () => {
    expect(diffDays('2026-11-24', '2026-11-27')).toBe(3);
    expect(diffDays('2026-11-24', '2026-11-20')).toBe(-4);
  });

  test('isValidDateStr rejects impossible dates', () => {
    expect(isValidDateStr('2026-02-28')).toBe(true);
    expect(isValidDateStr('2026-02-30')).toBe(false);
    expect(isValidDateStr('24/11/2026')).toBe(false);
  });

  test('localParts uses the gym time zone (Manila is UTC+8)', () => {
    expect(localParts(new Date('2026-11-24T17:30:00Z'), 'Asia/Manila')).toEqual({ date: '2026-11-25', hour: 1 });
  });
});

describe('computeExpiry', () => {
  test('daily pass ends the same day', () => {
    expect(computeExpiry('2026-11-24', 'daily')).toBe('2026-11-24');
  });

  test('monthly plan ends the day before the same date next month', () => {
    expect(computeExpiry('2026-11-24', 'monthly')).toBe('2026-12-23');
    expect(computeExpiry('2026-12-15', 'monthly')).toBe('2027-01-14');
  });

  test('monthly plan started on the 31st ends on the last day of a short month', () => {
    expect(computeExpiry('2026-01-31', 'monthly')).toBe('2026-02-28');
  });

  test('annual plan lasts 12 months, including leap day starts', () => {
    expect(computeExpiry('2026-11-24', 'annual')).toBe('2027-11-23');
    expect(computeExpiry('2028-02-29', 'annual')).toBe('2029-02-28');
  });

  test('unknown plan throws', () => {
    expect(() => computeExpiry('2026-11-24', 'weekly')).toThrow('Unknown plan');
  });
});

describe('computeRenewalStart', () => {
  test('active member: new plan starts after current expiry', () => {
    expect(computeRenewalStart('2026-11-30', '2026-11-24')).toBe('2026-12-01');
  });
  test('expiry today still counts as active', () => {
    expect(computeRenewalStart('2026-11-24', '2026-11-24')).toBe('2026-11-25');
  });
  test('expired or new member: starts today', () => {
    expect(computeRenewalStart('2026-11-01', '2026-11-24')).toBe('2026-11-24');
    expect(computeRenewalStart(null, '2026-11-24')).toBe('2026-11-24');
  });
});

describe('getStatus and canCheckIn', () => {
  const today = '2026-11-24';
  test.each([
    [null, 'none', null, false],
    ['2026-11-23', 'expired', -1, false],
    ['2026-11-24', 'expiring', 0, true],
    ['2026-11-27', 'expiring', 3, true],
    ['2026-11-28', 'active', 4, true],
  ])('expiry %s -> %s', (expiry, status, daysLeft, allowed) => {
    const result = getStatus(expiry, today);
    expect(result).toEqual({ status, daysLeft });
    expect(canCheckIn(result.status)).toBe(allowed);
  });
});

test('member codes are zero padded', () => {
  expect(formatMemberCode(7)).toBe('GYM-0007');
  expect(getPlan('monthly').price).toBe(1200);
  expect(getPlan('toString')).toBeNull();
});
