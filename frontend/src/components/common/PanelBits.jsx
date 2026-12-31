// Small building blocks shared by the admin and seller list pages, so the
// orders, returns, payments and earnings pages look and behave alike.
import { Loader2, ChevronLeft, ChevronRight, Inbox } from "lucide-react";

export const PageHeader = ({ title, subtitle, children }) => (
  <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-5">
    <div className="min-w-0">
      <h1 className="text-2xl font-bold text-gray-900 dark:text-white">{title}</h1>
      {subtitle && <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">{subtitle}</p>}
    </div>
    {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
  </div>
);

const PILL_TONES = {
  gray: "bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200",
  blue: "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300",
  amber: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  green: "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300",
  red: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300",
  purple: "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300",
};

// The colour each status is shown in, across orders, returns and payments.
const STATUS_TONE = {
  Processing: "blue",
  Shipped: "amber",
  Delivered: "green",
  Cancelled: "red",
  Pending: "amber",
  Approved: "blue",
  Rejected: "red",
  Refunded: "purple",
  success: "green",
  pending: "amber",
  failed: "red",
  refunded: "purple",
  paid: "amber",
  settling: "amber",
  ordered: "green",
  refund_failed: "red",
  started: "gray",
};

export const Pill = ({ tone = "gray", children, className = "" }) => (
  <span
    className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${PILL_TONES[tone] || PILL_TONES.gray} ${className}`}
  >
    {children}
  </span>
);

export const StatusPill = ({ status, label }) => (
  <Pill tone={STATUS_TONE[status] || "gray"}>{label || status}</Pill>
);

/** A row of filter buttons. options: [{ value, label, count? }] */
export const FilterTabs = ({ options, value, onChange, label = "Filter" }) => (
  <div role="tablist" aria-label={label} className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
    {options.map((option) => {
      const active = option.value === value;
      return (
        <button
          key={option.value || "all"}
          role="tab"
          aria-selected={active}
          onClick={() => onChange(option.value)}
          className={`shrink-0 px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
            active
              ? "bg-blue-600 text-white"
              : "bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700"
          }`}
        >
          {option.label}
          {typeof option.count === "number" && (
            <span className={`ml-1.5 text-xs ${active ? "text-blue-100" : "text-gray-400"}`}>{option.count}</span>
          )}
        </button>
      );
    })}
  </div>
);

export const Pager = ({ page, totalPages, onChange }) => {
  if (!totalPages || totalPages <= 1) return null;
  return (
    <nav aria-label="Pages" className="flex items-center justify-center gap-3 mt-5 text-sm">
      <button
        onClick={() => onChange(page - 1)}
        disabled={page <= 1}
        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 disabled:opacity-40"
      >
        <ChevronLeft size={16} /> Previous
      </button>
      <span className="text-gray-600 dark:text-gray-300">
        Page {page} of {totalPages}
      </span>
      <button
        onClick={() => onChange(page + 1)}
        disabled={page >= totalPages}
        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 disabled:opacity-40"
      >
        Next <ChevronRight size={16} />
      </button>
    </nav>
  );
};

export const Loading = () => (
  <div className="flex justify-center py-16" role="status" aria-label="Loading">
    <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
  </div>
);

export const ErrorNote = ({ error }) => (
  <div className="p-4 rounded-lg bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 text-sm">
    {error?.data?.message || "This could not be loaded. Try again in a moment."}
  </div>
);

export const Empty = ({ children }) => (
  <div className="flex flex-col items-center gap-2 py-14 text-gray-500 dark:text-gray-400 text-sm">
    <Inbox size={28} aria-hidden="true" />
    <p>{children}</p>
  </div>
);

export const Card = ({ className = "", children }) => (
  <div className={`bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 ${className}`}>
    {children}
  </div>
);

/** A figure with a label, for the summary rows at the top of a page. */
export const Stat = ({ label, value, hint, icon: Icon, tone = "blue" }) => {
  const tones = {
    blue: "bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-300",
    green: "bg-green-50 text-green-600 dark:bg-green-900/30 dark:text-green-300",
    amber: "bg-amber-50 text-amber-600 dark:bg-amber-900/30 dark:text-amber-300",
    red: "bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-300",
    purple: "bg-purple-50 text-purple-600 dark:bg-purple-900/30 dark:text-purple-300",
  };
  return (
    <Card className="p-4 flex items-start gap-3">
      {Icon && (
        <span className={`shrink-0 rounded-lg p-2 ${tones[tone]}`}>
          <Icon size={20} aria-hidden="true" />
        </span>
      )}
      <div className="min-w-0">
        <p className="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">{label}</p>
        <p className="text-xl font-bold text-gray-900 dark:text-white mt-0.5 truncate">{value}</p>
        {hint && <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{hint}</p>}
      </div>
    </Card>
  );
};
