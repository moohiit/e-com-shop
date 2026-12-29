// Small input guards shared by the controllers.

/**
 * A trimmed, non-empty string no longer than `max`, or null.
 * Objects and arrays are rejected, which keeps MongoDB operators such as
 * { $ne: null } out of query filters.
 */
export const str = (value, { max = 1000 } = {}) => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max) return null;
  return trimmed;
};

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Password length rules, the same for sign-up, reset and change. */
export const MIN_PASSWORD_LENGTH = 6;
export const MAX_PASSWORD_LENGTH = 128;

export const validPassword = (value) =>
  typeof value === "string" &&
  value.length >= MIN_PASSWORD_LENGTH &&
  value.length <= MAX_PASSWORD_LENGTH;

export const isObjectId = (value) =>
  typeof value === "string" && /^[a-f\d]{24}$/i.test(value);

const scrub = (node, depth = 0) => {
  if (!node || typeof node !== "object" || depth > 20) return;
  for (const key of Object.keys(node)) {
    if (key.startsWith("$")) {
      delete node[key];
    } else {
      scrub(node[key], depth + 1);
    }
  }
};

/**
 * Express middleware: removes every key that starts with "$" from the request
 * body, at any depth. No route in this app expects such a key, and removing
 * them means a JSON body can never smuggle a query operator into a filter.
 */
export const stripMongoOperators = (req, _res, next) => {
  scrub(req.body);
  next();
};
