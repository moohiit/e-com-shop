import { useSelector } from "react-redux";

// The three shared sample accounts behind the demo buttons on the login page.
// The server refuses most changes from them (backend/demo/guard.js); the UI
// uses these helpers to hide or disable the matching controls.

export const DEMO_HINT = "Switched off in the demo. Create a free account to try it.";

/** True while signed in as one of the demo accounts. */
export const useIsDemo = () => useSelector((state) => Boolean(state.auth.user?.isDemo));
