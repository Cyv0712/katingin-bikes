const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { authLimiter } = require('../middleware/rateLimiter');
const authMiddleware = require('../middleware/auth');

const SESSION_HOURS = 8;
const MAX_PASSWORD_LENGTH = 200;

function logAttempt(req, outcome) {
  // IP and outcome only. Never the password that was typed.
  console.log(`[Auth] Admin login ${outcome} from ${req.ip}`);
}

router.post('/login', authLimiter, (req, res) => {
  const password = req.body?.password;
  const adminPasswordHash = process.env.ADMIN_PASSWORD_HASH;
  const adminPasswordPlain = process.env.ADMIN_PASSWORD;

  if (!adminPasswordHash && !adminPasswordPlain) {
    console.error('ERROR: Admin credentials are not configured on the server (ADMIN_PASSWORD_HASH or ADMIN_PASSWORD).');
    return res.status(500).json({ message: 'Admin credentials not configured' });
  }

  if (!adminPasswordHash && adminPasswordPlain && process.env.NODE_ENV === 'production') {
    console.error('FATAL ERROR: Plaintext ADMIN_PASSWORD is not allowed in production. Set ADMIN_PASSWORD_HASH instead.');
    return res.status(500).json({ message: 'Admin credentials misconfigured' });
  }

  // Only a non-empty string can be a password (a JSON body can send numbers, objects, etc.)
  if (typeof password !== 'string' || !password || password.length > MAX_PASSWORD_LENGTH) {
    logAttempt(req, 'rejected (bad input)');
    return res.status(400).json({ message: 'Password required' });
  }

  let isValid = false;

  if (adminPasswordHash) {
    isValid = bcrypt.compareSync(password, adminPasswordHash);
  } else if (adminPasswordPlain) {
    if (adminPasswordPlain === 'admin123') {
      // Never accept the well-known default, even in development
      console.error('ERROR: ADMIN_PASSWORD is the default "admin123". Login is refused until it is changed.');
      return res.status(500).json({ message: 'Admin credentials misconfigured' });
    }
    console.warn('WARNING: ADMIN_PASSWORD is stored in plain text. Please migrate to ADMIN_PASSWORD_HASH.');
    isValid = (password === adminPasswordPlain);
  }

  if (!isValid) {
    logAttempt(req, 'FAILED');
    return res.status(401).json({ message: 'Invalid credentials' });
  }

  const token = jwt.sign(
    { role: 'admin' },
    process.env.JWT_SECRET,
    { algorithm: 'HS256', expiresIn: `${SESSION_HOURS}h` }
  );

  const isProd = process.env.NODE_ENV === 'production';
  res.cookie('adminToken', token, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    maxAge: SESSION_HOURS * 60 * 60 * 1000
  });

  logAttempt(req, 'succeeded');
  // The token travels only in the HttpOnly cookie, so page scripts can never read it
  res.json({ success: true });
});

// The admin page asks this on load. It is the only thing that decides whether to
// show the dashboard, because only the server can tell if the cookie is a real session.
router.get('/me', authMiddleware, (req, res) => {
  res.json({ authenticated: true });
});

router.post('/logout', (req, res) => {
  const isProd = process.env.NODE_ENV === 'production';
  res.clearCookie('adminToken', {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax'
  });
  res.json({ success: true, message: 'Logged out successfully' });
});

module.exports = router;
