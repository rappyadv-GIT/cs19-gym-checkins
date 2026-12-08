// Date helpers. Membership dates are plain calendar days ("YYYY-MM-DD"),
// computed in UTC so that adding days/months is never shifted by time zones.

const DAY_MS = 24 * 60 * 60 * 1000;

function getTimeZone() {
  return process.env.APP_TZ || 'Asia/Manila';
}

function pad(n) {
  return String(n).padStart(2, '0');
}

function parseDate(str) {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatDate(date) {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

// true only for real calendar dates such as 2026-02-28 (not 2026-02-30)
function isValidDateStr(str) {
  if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  return formatDate(parseDate(str)) === str;
}

function addDays(str, days) {
  const d = parseDate(str);
  d.setUTCDate(d.getUTCDate() + days);
  return formatDate(d);
}

function daysInMonth(year, monthIndex) {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

// Adds months and clamps to the last day of the month when needed
// (Jan 31 + 1 month = Feb 28/29). Returns whether clamping happened.
function addMonths(str, months) {
  const [y, m, d] = str.split('-').map(Number);
  const total = m - 1 + months;
  const year = y + Math.floor(total / 12);
  const month = ((total % 12) + 12) % 12;
  const lastDay = daysInMonth(year, month);
  const clamped = d > lastDay;
  return {
    date: formatDate(new Date(Date.UTC(year, month, Math.min(d, lastDay)))),
    clamped,
  };
}

// Whole days from a to b (positive when b is later)
function diffDays(a, b) {
  return Math.round((parseDate(b) - parseDate(a)) / DAY_MS);
}

// Calendar date and hour of a moment in the gym's time zone
function localParts(moment = new Date(), timeZone = getTimeZone()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(moment);
  const get = (type) => parts.find((p) => p.type === type).value;
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    hour: Number(get('hour')) % 24,
  };
}

function today(moment = new Date()) {
  return localParts(moment).date;
}

function startOfMonth(str) {
  return `${str.slice(0, 7)}-01`;
}

module.exports = {
  parseDate,
  formatDate,
  isValidDateStr,
  addDays,
  addMonths,
  diffDays,
  localParts,
  today,
  startOfMonth,
  getTimeZone,
};
