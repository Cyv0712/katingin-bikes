// Startup checks for the settings that protect the admin panel. In production the
// server refuses to boot if any of them is weak, so a copied-from-README placeholder
// can never quietly go live.

const MIN_JWT_SECRET_LENGTH = 32;

// Values copied from README / .env.example / old code, or just obvious
const PLACEHOLDER_PATTERNS = [
  /your_secure/i,
  /secret_key/i,
  /fallback_secret/i,
  /change[-_ ]?me/i,
  /^test-?secret$/i,
  /^secret$/i,
  /^password$/i,
];

const BCRYPT_HASH_RE = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

function validateSecurityConfig(env = process.env) {
  const problems = [];

  const secret = env.JWT_SECRET || '';
  if (secret.length < MIN_JWT_SECRET_LENGTH) {
    problems.push(`JWT_SECRET must be at least ${MIN_JWT_SECRET_LENGTH} characters (generate one with: node -e "console.log(require('crypto').randomBytes(48).toString('hex'))")`);
  } else if (PLACEHOLDER_PATTERNS.some((re) => re.test(secret))) {
    problems.push('JWT_SECRET looks like a placeholder from the README or .env.example. Use a random value.');
  }

  if (!env.ADMIN_PASSWORD_HASH) {
    problems.push('ADMIN_PASSWORD_HASH is required (run: npm run generate-hash).');
  } else if (!BCRYPT_HASH_RE.test(env.ADMIN_PASSWORD_HASH)) {
    problems.push('ADMIN_PASSWORD_HASH is not a valid bcrypt hash (a placeholder, or a $ got mangled when pasting it).');
  }

  if (env.ADMIN_PASSWORD) {
    problems.push('ADMIN_PASSWORD (plaintext) must not be set in production. Remove it and use ADMIN_PASSWORD_HASH.');
  }

  return problems;
}

module.exports = { validateSecurityConfig, MIN_JWT_SECRET_LENGTH };
