import { Link } from "react-router-dom";
import { format, parse } from "date-fns";
import { Wallet, Truck, RotateCcw, Ban } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { useGetSellerEarningsQuery } from "../../features/order/sellerOrderApi";
import {
  PageHeader,
  StatusPill,
  Pill,
  Loading,
  ErrorNote,
  Empty,
  Card,
  Stat,
} from "../../components/common/PanelBits";
import { shortOrderId } from "../../utils/orderId";
import { formatINR, formatINRWhole } from "../../utils/money";

export default function Earnings() {
  const { data, isLoading, isError, error } = useGetSellerEarningsQuery();

  if (isLoading) return <Loading />;
  if (isError) return <ErrorNote error={error} />;

  const { totals, months, recent, deliveredLines } = data.data;
  const chart = months.map((m) => ({
    ...m,
    label: format(parse(m.month, "yyyy-MM", new Date()), "MMM"),
  }));
  const deliveredTotal = totals.online + totals.cashOnDelivery;

  return (
    <div className="p-1 sm:p-2">
      <PageHeader
        title="Earnings"
        subtitle="Worked out from your delivered items, less refunds on returns. ShopEase is a portfolio project, so no money is paid out."
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        <Stat
          label="Earned"
          icon={Wallet}
          tone="green"
          value={formatINRWhole(totals.earned)}
          hint={`${deliveredLines} delivered item${deliveredLines === 1 ? "" : "s"}`}
        />
        <Stat label="On the way" icon={Truck} tone="blue" value={formatINRWhole(totals.onTheWay)} hint="Processing or shipped" />
        <Stat label="Refunded" icon={RotateCcw} tone="purple" value={formatINRWhole(totals.refunded)} hint="On approved returns" />
        <Stat label="Cancelled" icon={Ban} tone="red" value={formatINRWhole(totals.cancelled)} hint="Never earned" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3 mb-6">
        <Card className="p-4 lg:col-span-2">
          <h2 className="font-semibold text-gray-900 dark:text-white mb-3">Last six months</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart} margin={{ left: 0, right: 8, top: 8 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tickLine={false} />
                <YAxis tickFormatter={(v) => formatINRWhole(v)} width={80} tickLine={false} axisLine={false} />
                <Tooltip formatter={(value, name) => [formatINR(value), name === "earned" ? "Earned" : "Refunded"]} />
                <Legend formatter={(name) => (name === "earned" ? "Earned" : "Refunded")} />
                <Bar dataKey="earned" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                <Bar dataKey="refunded" fill="#a855f7" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-4">
          <h2 className="font-semibold text-gray-900 dark:text-white mb-3">How delivered items were paid</h2>
          {deliveredTotal === 0 ? (
            <p className="text-sm text-gray-500">Nothing delivered yet.</p>
          ) : (
            <div className="space-y-4 text-sm">
              {[
                { label: "Paid online", value: totals.online, color: "bg-amber-500" },
                { label: "Cash on delivery", value: totals.cashOnDelivery, color: "bg-blue-500" },
              ].map((row) => (
                <div key={row.label}>
                  <div className="flex justify-between mb-1">
                    <span>{row.label}</span>
                    <span className="font-semibold">{formatINR(row.value)}</span>
                  </div>
                  <div className="h-2 rounded-full bg-gray-100 dark:bg-gray-700 overflow-hidden">
                    <div
                      className={`h-full ${row.color}`}
                      style={{ width: `${Math.round((row.value / deliveredTotal) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card className="p-4">
        <h2 className="font-semibold text-gray-900 dark:text-white mb-3">Latest sales</h2>
        {recent.length === 0 ? (
          <Empty>No sales yet.</Empty>
        ) : (
          <ul className="divide-y divide-gray-100 dark:divide-gray-700">
            {recent.map((sale) => (
              <li key={sale._id} className="py-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                <Link
                  to={`/seller/order/${sale._id}`}
                  className="font-mono font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                >
                  #{shortOrderId(sale.order || sale._id)}
                </Link>
                <span className="text-gray-500 text-xs">{format(new Date(sale.createdAt), "d MMM yyyy")}</span>
                <span className="text-xs text-gray-500">
                  {sale.items} item{sale.items === 1 ? "" : "s"} ·{" "}
                  {sale.paymentMethod === "Cash on Delivery" ? "cash on delivery" : "online"}
                </span>
                <span className="flex flex-wrap gap-1">
                  {sale.statuses.map((s) => (
                    <StatusPill key={s} status={s} />
                  ))}
                  {sale.isPaid && <Pill tone="green">Paid</Pill>}
                </span>
                <span className="ml-auto font-semibold whitespace-nowrap">{formatINR(sale.amount)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
