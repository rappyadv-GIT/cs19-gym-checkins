// Tiny schema validator used as route middleware.
// Each field: { type, required, min, max, enum, pattern, label }
function validateBody(schema) {
  return (req, res, next) => {
    const body = req.body || {};
    const errors = [];
    const cleaned = {};

    for (const [field, rules] of Object.entries(schema)) {
      const label = rules.label || field;
      let value = body[field];

      if (typeof value === 'string') value = value.trim();
      const missing = value === undefined || value === null || value === '';

      if (missing) {
        if (rules.required) errors.push(`${label} is required`);
        continue;
      }

      if (rules.type === 'number') {
        value = Number(value);
        if (!Number.isFinite(value)) {
          errors.push(`${label} must be a number`);
          continue;
        }
        if (rules.min !== undefined && value < rules.min) errors.push(`${label} must be at least ${rules.min}`);
      } else if (rules.type === 'string') {
        if (typeof value !== 'string') {
          errors.push(`${label} must be text`);
          continue;
        }
        if (rules.max && value.length > rules.max) errors.push(`${label} must be at most ${rules.max} characters`);
        if (rules.min && value.length < rules.min) errors.push(`${label} must be at least ${rules.min} characters`);
      }

      if (rules.enum && !rules.enum.includes(value)) {
        errors.push(`${label} must be one of: ${rules.enum.join(', ')}`);
      }
      if (rules.pattern && !rules.pattern.test(String(value))) {
        errors.push(rules.patternMessage || `${label} is not valid`);
      }
      if (rules.custom) {
        const msg = rules.custom(value);
        if (msg) errors.push(msg);
      }
      cleaned[field] = value;
    }

    if (errors.length) {
      return res.status(400).json({ error: errors[0], errors });
    }
    req.valid = cleaned;
    return next();
  };
}

module.exports = { validateBody };
