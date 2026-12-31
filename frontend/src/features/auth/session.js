// The browser keeps only the signed-in account's profile (name, role, ...).
// The sign-in itself is an httpOnly cookie that scripts cannot read, so a
// script injected into the page cannot steal the session. The server is asked
// to confirm the profile when the site loads (GET /api/auth/session).
import { jwtDecode } from "jwt-decode";

const USER_KEY = "user";
// Earlier versions kept the token itself under this key.
const LEGACY_TOKEN_KEY = "token";

export const storedUser = () => {
  try {
    const user = JSON.parse(localStorage.getItem(USER_KEY));
    return user && typeof user === "object" && user._id ? user : null;
  } catch {
    return null;
  }
};

export const storeUser = (user) => {
  if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
  else localStorage.removeItem(USER_KEY);
};

/** The id of the signed-in account, for keys such as the saved cart. */
export const currentUserId = () => storedUser()?._id || null;

/**
 * Removes a token an earlier version left in localStorage and returns the
 * profile it carried, so someone signed in before the change stays signed in
 * (their cookie was set at the same time). Returns null if there was none.
 */
export const takeLegacyUser = () => {
  const token = localStorage.getItem(LEGACY_TOKEN_KEY);
  if (!token) return null;
  localStorage.removeItem(LEGACY_TOKEN_KEY);
  try {
    const decoded = jwtDecode(token);
    if (!decoded?.id || decoded.exp * 1000 < Date.now()) return null;
    const { id, iat: _iat, exp: _exp, ...profile } = decoded;
    const user = { ...profile, _id: id, id };
    storeUser(user);
    return user;
  } catch {
    return null;
  }
};
