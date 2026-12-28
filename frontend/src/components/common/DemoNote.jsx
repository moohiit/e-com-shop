import { Lock } from "lucide-react";
import { DEMO_HINT } from "../../features/demo/demo";

/** A one-line explanation shown where a control is switched off for demo accounts. */
const DemoNote = ({ children = DEMO_HINT, className = "" }) => (
  <p
    className={`inline-flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-900/50 rounded-lg px-2.5 py-1.5 ${className}`}
  >
    <Lock size={12} className="shrink-0" aria-hidden="true" />
    <span>{children}</span>
  </p>
);

export default DemoNote;
