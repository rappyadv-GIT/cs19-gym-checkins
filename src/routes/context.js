// Gives every route the database, the current time and "today" in the gym's time zone.
const { localParts } = require('../utils/dates');

function ctx(req) {
  const now = req.app.locals.now();
  const local = localParts(now);
  return { db: req.app.locals.db, now, today: local.date, hour: local.hour };
}

module.exports = { ctx };
