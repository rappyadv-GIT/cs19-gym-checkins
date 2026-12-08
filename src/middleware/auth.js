// PIN-based access control.
//   owner -> everything (payments report, revenue, delete members)
//   staff -> front desk work (register, renew, check-in)
// The browser sends the PIN in the "x-staff-pin" header.
const crypto = require('crypto');

const ROLE_RANK = { staff: 1, owner: 2 };

function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

function getPins() {
  return {
    owner: process.env.OWNER_PIN || '9999',
    staff: process.env.STAFF_PIN || '1234',
  };
}

function roleForPin(pin) {
  if (!pin) return null;
  const pins = getPins();
  if (safeEqual(pin, pins.owner)) return 'owner';
  if (safeEqual(pin, pins.staff)) return 'staff';
  return null;
}

// Attaches req.role when a valid PIN is present (never blocks).
function identify(req, _res, next) {
  req.role = roleForPin(req.get('x-staff-pin'));
  next();
}

// Blocks the request unless the caller has at least `minRole`.
function requireRole(minRole) {
  return (req, res, next) => {
    if (!req.role) {
      return res.status(401).json({ error: 'Login required. Enter your staff PIN.' });
    }
    if (ROLE_RANK[req.role] < ROLE_RANK[minRole]) {
      return res.status(403).json({ error: `Only the ${minRole} can do this.` });
    }
    return next();
  };
}

module.exports = { identify, requireRole, roleForPin };
