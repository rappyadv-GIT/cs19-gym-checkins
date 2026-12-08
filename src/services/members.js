// Database queries for members, shared by the routes.
const { getStatus, formatMemberCode } = require('./membership');

const MEMBER_SELECT = `
  SELECT m.*,
    (SELECT MAX(p.expiry_date) FROM payments p WHERE p.member_id = m.id) AS expiry_date,
    (SELECT p.plan FROM payments p WHERE p.member_id = m.id
       ORDER BY p.expiry_date DESC, p.id DESC LIMIT 1) AS current_plan,
    (SELECT MAX(c.checked_in_at) FROM checkins c WHERE c.member_id = m.id) AS last_checkin
  FROM members m
`;

// Adds computed fields (status, days left) to a database row.
function decorate(row, todayStr) {
  if (!row) return null;
  const { status, daysLeft } = getStatus(row.expiry_date, todayStr);
  return { ...row, status, days_left: daysLeft };
}

function listMembers(db, todayStr, { q, status } = {}) {
  let sql = MEMBER_SELECT;
  const params = [];
  if (q) {
    sql += ' WHERE m.full_name LIKE ? OR m.member_code LIKE ? OR m.phone LIKE ?';
    const like = `%${q}%`;
    params.push(like, like, like);
  }
  sql += ' ORDER BY m.full_name COLLATE NOCASE';
  let members = db.all(sql, params).map((r) => decorate(r, todayStr));
  if (status) members = members.filter((m) => m.status === status);
  return members;
}

function getMemberById(db, id, todayStr) {
  return decorate(db.get(`${MEMBER_SELECT} WHERE m.id = ?`, [id]), todayStr);
}

// Accepts "GYM-0007", "gym-7", "7" or a QR payload containing the code.
function findMemberByCode(db, input, todayStr) {
  const text = String(input || '').trim().toUpperCase();
  const match = text.match(/^(?:GYM-?)?0*(\d+)$/) || text.match(/GYM-0*(\d+)/);
  if (!match) return null;
  return getMemberById(db, Number(match[1]), todayStr);
}

function createMember(db, { full_name, phone, email }, createdAt) {
  const { lastInsertRowid } = db.run(
    'INSERT INTO members (full_name, phone, email, created_at) VALUES (?, ?, ?, ?)',
    [full_name, phone, email, createdAt],
  );
  db.run('UPDATE members SET member_code = ? WHERE id = ?', [formatMemberCode(lastInsertRowid), lastInsertRowid]);
  return lastInsertRowid;
}

module.exports = { decorate, listMembers, getMemberById, findMemberByCode, createMember };
