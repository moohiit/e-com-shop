import { useState } from "react";
import { Link } from "react-router-dom";
import { format } from "date-fns";
import { CheckCircle2, AlertTriangle, RotateCcw, XCircle, ShieldCheck } from "lucide-react";
import {
  useGetAllTransactionsQuery,
  useGetCheckoutIssuesQuery,
  useGetRefundIssuesQuery,
} from "../../features/transaction/transactionApi";
import { useIsDemo } from "../../features/demo/demo";
import DemoNote from "../../components/common/DemoNote";
import {
  PageHeader,
  FilterTabs,
  StatusPill,
  Pager,
  Loading,
  ErrorNote,
  Empty,
  Card,
  Stat,
} from "../../components/common/PanelBits";
import { shortOrderId } from "../../utils/orderId";
import { formatINR, formatINRWhole } from "../../utils/money";

const STATUS_LABEL = {
  success: "Paid",
  pending: "Pending",
  failed: "Failed",
  refunded: "Refunded",
};

// What each kind of checkout problem means, and what to do about it.
const CHECKOUT_LABEL = {
  refund_failed: {
    title: "Refund refused",
    help: "No order was placed and Razorpay refused the refund. Refund it from the Razorpay dashboard.",
  },
  paid: {
    title: "Paid, no order yet",
    help: "Razorpay reported the payment but the order has not been placed. The server retries every few minutes.",
  },
  settling: {
    title: "Being placed",
    help: "The server is placing this order now, or was cut off doing it and will retry.",
  },
  ordered: { title: "Order placed", help: "" },
  refunded: { title: "Refunded", help: "" },
};

const NeedsAttention = () => {
  const [all, setAll] = useState(false);
  const { data, isLoading, isError, error } = useGetCheckoutIssuesQuery({ all });
  const checkouts = data?.checkouts || [];

  return (
    <Card className="p-4 mb-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 className="font-semibold text-gray-900 dark:text-white">
          {all ? "Online checkouts (last 50)" : "Payments that need a look"}
        </h2>
        <button onClick={() => setAll((v) => !v)} className="text-sm text-blue-600 dark:text-blue-400 hover:underline">
          {all ? "Show only problems" : "Show every paid checkout"}
        </button>
      </div>
      {isLoading ? (
        <Loading />
      ) : isError ? (
        <ErrorNote error={error} />
      ) : checkouts.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-green-700 dark:text-green-400">
          <ShieldCheck size={18} aria-hidden="true" />
          {all ? "No online checkouts have been paid yet." : "Nothing needs a look: every payment has an order or was refunded."}
        </p>
      ) : (
        <ul className="divide-y divide-gray-100 dark:divide-gray-700">
          {checkouts.map((c) => {
            const label = CHECKOUT_LABEL[c.status] || { title: c.status, help: "" };
            const amount = c.amountPaid ?? c.amount;
            return (
              <li key={c._id} className="py-3 text-sm flex flex-col sm:flex-row sm:items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill status={c.status} label={label.title} />
                    <span className="font-semibold">{typeof amount === "number" ? formatINR(amount / 100) : "—"}</span>
                    <span className="text-gray-500 truncate">{c.user?.name || "Unknown buyer"}</span>
                  </div>
                  {label.help && <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{label.help}</p>}
                  {c.note && <p className="text-xs text-gray-600 dark:text-gray-300 mt-1">Reason: {c.note}</p>}
                </div>
                <div className="text-xs text-gray-500 sm:text-right shrink-0 space-y-0.5">
                  <p className="font-mono break-all">{c.paymentId}</p>
                  <p>{format(new Date(c.paidAt || c.updatedAt), "d MMM yyyy, HH:mm")}</p>
                  {c.order && (
                    <Link
                      to={`/admin/orders?q=${shortOrderId(c.order)}`}
                      className="font-mono text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      #{shortOrderId(c.order)}
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
};

// Refunds of single items, sent when an item is cancelled (by the buyer or the
// seller) or a return is approved. Kept on the order item (refund.status).
const REFUND_LABEL = {
  failed: {
    title: "Refund refused",
    help: "The refund did not go through. The item is cancelled and back in stock; send the money from the Razorpay dashboard.",
  },
  pending: {
    title: "Refund unfinished",
    help: "The refund was started but the server stopped before Razorpay answered. Check the payment in the Razorpay dashboard before refunding it by hand.",
  },
  refunded: { title: "Refunded", help: "" },
};

const ItemRefunds = () => {
  const [all, setAll] = useState(false);
  const { data, isLoading, isError, error } = useGetRefundIssuesQuery({ all });
  const refunds = data?.refunds || [];

  return (
    <Card className="p-4 mb-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 className="font-semibold text-gray-900 dark:text-white">
          {all ? "Item refunds (latest)" : "Item refunds that need a look"}
        </h2>
        <button onClick={() => setAll((v) => !v)} className="text-sm text-blue-600 dark:text-blue-400 hover:underline">
          {all ? "Show only problems" : "Show every item refund"}
        </button>
      </div>
      {isLoading ? (
        <Loading />
      ) : isError ? (
        <ErrorNote error={error} />
      ) : refunds.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-green-700 dark:text-green-400">
          <ShieldCheck size={18} aria-hidden="true" />
          {all ? "No item has been refunded yet." : "Nothing needs a look: every cancelled or returned item was refunded."}
        </p>
      ) : (
        <ul className="divide-y divide-gray-100 dark:divide-gray-700">
          {refunds.map((r) => {
            const label = REFUND_LABEL[r.status] || { title: r.status, help: "" };
            return (
              <li key={`${r.order}-${r.product}`} className="py-3 text-sm flex flex-col sm:flex-row sm:items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill status={r.status} label={label.title} />
                    <span className="font-semibold">{typeof r.amount === "number" ? formatINR(r.amount) : "—"}</span>
                    <span className="text-gray-500 truncate">{r.user?.name || "Unknown buyer"}</span>
                  </div>
                  <p className="text-xs text-gray-600 dark:text-gray-300 mt-1 truncate">
                    {r.name}
                    {r.method === "bank_transfer" && " · cash on delivery, owed by bank transfer"}
                  </p>
                  {label.help && <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{label.help}</p>}
                  {r.note && <p className="text-xs text-gray-600 dark:text-gray-300 mt-1">Reason: {r.note}</p>}
                </div>
                <div className="text-xs text-gray-500 sm:text-right shrink-0 space-y-0.5">
                  {r.refundId && <p className="font-mono break-all">{r.refundId}</p>}
                  {r.at && <p>{format(new Date(r.at), "d MMM yyyy, HH:mm")}</p>}
                  <Link
                    to={`/admin/orders?q=${shortOrderId(r.order)}`}
                    className="font-mono text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    #{shortOrderId(r.order)}
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
};

export default function AdminPayments() {
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const isDemo = useIsDemo();
  const { data, isLoading, isFetching, isError, error } = useGetAllTransactionsQuery({ page, limit: 25, status });
  const summary = data?.summary || {};
  const transactions = data?.transactions || [];

  const tabs = [
    { value: "", label: "All" },
    ...Object.entries(STATUS_LABEL).map(([value, label]) => ({ value, label, count: summary[value]?.count || 0 })),
  ];

  return (
    <div className="p-1 sm:p-2">
      <PageHeader
        title="Payments"
        subtitle="Online payments taken through Razorpay. Cash-on-delivery orders are in Orders."
      />
      {isDemo && (
        <DemoNote className="mb-4">Payment ids and emails of real customers are hidden in the demo.</DemoNote>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        <Stat
          label="Paid"
          icon={CheckCircle2}
          tone="green"
          value={formatINRWhole(summary.success?.amount)}
          hint={`${summary.success?.count || 0} payments`}
        />
        <Stat
          label="Refunded"
          icon={RotateCcw}
          tone="purple"
          value={formatINRWhole(summary.refunded?.amount)}
          hint={`${summary.refunded?.count || 0} payments`}
        />
        <Stat
          label="Pending"
          icon={AlertTriangle}
          tone="amber"
          value={formatINRWhole(summary.pending?.amount)}
          hint={`${summary.pending?.count || 0} payments`}
        />
        <Stat
          label="Failed"
          icon={XCircle}
          tone="red"
          value={formatINRWhole(summary.failed?.amount)}
          hint={`${summary.failed?.count || 0} payments`}
        />
      </div>

      <NeedsAttention />
      <ItemRefunds />

      <div className="mb-4">
        <FilterTabs
          label="Payment status"
          options={tabs}
          value={status}
          onChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
        />
      </div>

      {isLoading ? (
        <Loading />
      ) : isError ? (
        <ErrorNote error={error} />
      ) : transactions.length === 0 ? (
        <Empty>{status ? "No payments with this status." : "No online payments yet."}</Empty>
      ) : (
        <div className={isFetching ? "opacity-60 transition-opacity" : ""}>
          <Card className="hidden md:block overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 dark:bg-gray-900/40 text-left text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Buyer</th>
                  <th className="px-4 py-3">Payment id</th>
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                {transactions.map((tx) => (
                  <tr key={tx._id}>
                    <td className="px-4 py-3 whitespace-nowrap">{format(new Date(tx.paymentTime || tx.createdAt), "d MMM yyyy, HH:mm")}</td>
                    <td className="px-4 py-3 max-w-[14rem]">
                      <p className="truncate">{tx.user?.name || "Deleted account"}</p>
                      <p className="text-xs text-gray-500 truncate">{tx.email}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs break-all">{tx.paymentId}</td>
                    <td className="px-4 py-3">
                      {tx.order?._id ? (
                        <Link
                          to={`/admin/orders?q=${shortOrderId(tx.order._id)}`}
                          className="font-mono text-blue-600 dark:text-blue-400 hover:underline"
                        >
                          #{shortOrderId(tx.order._id)}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold whitespace-nowrap">{formatINR(tx.amount)}</td>
                    <td className="px-4 py-3">
                      <StatusPill status={tx.status} label={STATUS_LABEL[tx.status]} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          <div className="md:hidden space-y-3">
            {transactions.map((tx) => (
              <Card key={tx._id} className="p-4 text-sm">
                <div className="flex justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{tx.user?.name || "Deleted account"}</p>
                    <p className="text-xs text-gray-500">{format(new Date(tx.paymentTime || tx.createdAt), "d MMM yyyy, HH:mm")}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold">{formatINR(tx.amount)}</p>
                    <StatusPill status={tx.status} label={STATUS_LABEL[tx.status]} />
                  </div>
                </div>
                <p className="mt-2 font-mono text-xs text-gray-500 break-all">{tx.paymentId}</p>
                {tx.order?._id && (
                  <Link
                    to={`/admin/orders?q=${shortOrderId(tx.order._id)}`}
                    className="mt-1 inline-block font-mono text-xs text-blue-600 dark:text-blue-400"
                  >
                    Order #{shortOrderId(tx.order._id)}
                  </Link>
                )}
              </Card>
            ))}
          </div>

          <Pager page={page} totalPages={data?.totalPages} onChange={setPage} />
        </div>
      )}
    </div>
  );
}
