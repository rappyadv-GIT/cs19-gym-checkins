const express = require('express');
const { roleForPin } = require('../middleware/auth');

const router = express.Router();

// POST /api/auth/login { pin } -> { role }
router.post('/login', (req, res) => {
  const role = roleForPin(req.body && String(req.body.pin || '').trim());
  if (!role) return res.status(401).json({ error: 'Wrong PIN' });
  return res.json({ role });
});

// GET /api/auth/me -> role of the PIN in the header
router.get('/me', (req, res) => {
  if (!req.role) return res.status(401).json({ error: 'Not logged in' });
  return res.json({ role: req.role });
});

module.exports = router;
