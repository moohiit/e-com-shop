import { Fragment, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { format } from "date-fns";
import { ChevronDown, Search, MapPin, Store } from "lucide-react";
import { useGetAllOrdersQuery } from "../../features/order/orderApi";
import { useIsDemo } from "../../features/demo/demo";
import DemoNote from "../../components/common/DemoNote";
import {
  PageHeader,
  StatusPill,
  Pill,
  Pager,
  Loading,
  ErrorNote,
  Empty,
  Card,
} from "../../components/common/PanelBits";
import { shortOrderId } from "../../utils/orderId";
import { formatINR } from "../../utils/money";
import { PLACEHOLDER_IMAGE } from "../../utils/images";

const STATUSES = ["Processing", "Shipped", "Delivered", "Cancelled"];
const selectClass =
  "border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100";

/** One pill per status the order's items are in, e.g. "2 Shipped". */
const ItemStatuses = ({ items = [] }) => {
  const counts = items.reduce((acc, item) => {
    acc[item.orderStatus] = (acc[item.orderStatus] || 0) + 1;
    return acc;
  }, {});
  return (
    <div className="flex flex-wrap gap-1">
      {Object.entries(counts).map(([status, n]) => (
        <StatusPill key={status} status={status} label={items.length > 1 ? `${n} ${status}` : status} />
      ))}
    </div>
  );
};

const Payment = ({ order }) => (
  <div className="flex flex-col gap-1 items-start">
    <span className="text-xs text-gray-600 dark:text-gray-300">
      {order.paymentMethod === "Cash on Delivery" ? "Cash on delivery" : "Online"}
    </span>
    {order.isPaid ? <Pill tone="green">Paid</Pill> : <Pill tone="amber">Not paid yet</Pill>}
  </div>
);

const OrderDetail = ({ order }) => {
  const address = order.shippingAddress;
  return (
    <div className="grid gap-4 md:grid-cols-3 text-sm">
      <div className="md:col-span-2 space-y-2">
        {order.orderItems.map((item) => (
          <div key={item._id} className="flex items-center gap-3">
            <img
              src={item.product?.images?.[0]?.imageUrl || PLACEHOLDER_IMAGE}
              alt=""
              className="w-10 h-10 rounded object-cover bg-gray-100 dark:bg-gray-700 shrink-0"
              loading="lazy"
            />
            <div className="min-w-0 flex-1">
              <p className="font-medium truncate">{item.name}</p>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {item.quantity} × {formatINR(item.price)}
                {item.cancellationReason ? ` · Cancelled: ${item.cancellationReason}` : ""}
                {item.carrier ? ` · ${item.carrier}${item.trackingNumber ? ` ${item.trackingNumber}` : ""}` : ""}
              </p>
            </div>
            <StatusPill status={item.orderStatus} />
          </div>
        ))}
        <div className="pt-2 border-t border-gray-100 dark:border-gray-700 text-xs text-gray-500 dark:text-gray-400 flex flex-wrap gap-x-4 gap-y-1">
          <span>Items {formatINR(order.itemsPrice)}</span>
          <span>Discount −{formatINR(order.totalDiscount)}</span>
          <span>Tax {formatINR(order.taxPrice)}</span>
          <span>Delivery {order.shippingPrice ? formatINR(order.shippingPrice) : "free"}</span>
          <span className="font-semibold text-gray-800 dark:text-gray-100">Total {formatINR(order.totalPrice)}</span>
        </div>
      </div>
      <div className="space-y-3">
        {address && (
          <div>
            <p className="text-xs uppercase tracking-wide text-gray-500 flex items-center gap-1 mb-1">
              <MapPin size={12} /> Ship to
            </p>
            <p>{address.fullName}</p>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {[address.flatOrBuilding, address.locality, address.city, address.state, address.pincode]
                .filter(Boolean)
                .join(", ")}
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400">{address.mobileNumber}</p>
          </div>
        )}
        {order.sellerOrders?.length > 0 && (
          <div>
            <p className="text-xs uppercase tracking-wide text-gray-500 flex items-center gap-1 mb-1">
              <Store size={12} /> Sellers
            </p>
            {order.sellerOrders.map((so) => (
              <p key={so._id} className="text-xs">
                {so.seller?.name || "Seller"} · {formatINR(so.totalPrice)}
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default function AdminOrders() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState(searchParams.get("q") || "");
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [payment, setPayment] = useState("");
  const [open, setOpen] = useState(null);
  const isDemo = useIsDemo();

  // Search as the admin types, but not on every key press.
  const [q, setQ] = useState(query);
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(query.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [query]);
  useEffect(() => {
    if (q) setSearchParams({ q }, { replace: true });
    else setSearchParams({}, { replace: true });
  }, [q, setSearchParams]);

  const { data, isLoading, isFetching, isError, error } = useGetAllOrdersQuery({
    page,
    limit: 15,
    status,
    payment,
    q,
  });
  const orders = data?.orders || [];
  const toggle = (id) => setOpen((current) => (current === id ? null : id));

  return (
    <div className="p-1 sm:p-2">
      <PageHeader
        title="Orders"
        subtitle={data ? `${data.total} order${data.total === 1 ? "" : "s"}, newest first` : "Every order in the store"}
      />
      {isDemo && (
        <DemoNote className="mb-4">
          The demo admin can look and change nothing. Real customers' names, emails and addresses are hidden.
        </DemoNote>
      )}

      <div className="flex flex-col sm:flex-row gap-2 mb-4">
        <label className="relative flex-1 max-w-sm">
          <span className="sr-only">Order number</span>
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Order number, e.g. 3F2A9C1B"
            className={`${selectClass} w-full pl-9`}
          />
        </label>
        <select
          aria-label="Item status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          className={selectClass}
        >
          <option value="">Any status</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              Has {s.toLowerCase()} items
            </option>
          ))}
        </select>
        <select
          aria-label="Payment"
          value={payment}
          onChange={(e) => {
            setPayment(e.target.value);
            setPage(1);
          }}
          className={selectClass}
        >
          <option value="">Any payment</option>
          <option value="online">Online</option>
          <option value="cod">Cash on delivery</option>
        </select>
      </div>

      {isLoading ? (
        <Loading />
      ) : isError ? (
        <ErrorNote error={error} />
      ) : orders.length === 0 ? (
        <Empty>{q || status || payment ? "No order matches these filters." : "No orders yet."}</Empty>
      ) : (
        <div className={isFetching ? "opacity-60 transition-opacity" : ""}>
          {/* Wide screens: a table, each row opens its details */}
          <Card className="hidden md:block overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 dark:bg-gray-900/40 text-left text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Items</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3">Payment</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 sr-only">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                {orders.map((order) => (
                  <Fragment key={order._id}>
                    <tr
                      className="hover:bg-gray-50 dark:hover:bg-gray-700/40 cursor-pointer"
                      onClick={() => toggle(order._id)}
                    >
                      <td className="px-4 py-3">
                        <p className="font-mono font-semibold">#{shortOrderId(order._id)}</p>
                        <p className="text-xs text-gray-500">{format(new Date(order.createdAt), "d MMM yyyy, HH:mm")}</p>
                      </td>
                      <td className="px-4 py-3 max-w-[14rem]">
                        <p className="truncate">{order.user?.name || "Deleted account"}</p>
                        <p className="text-xs text-gray-500 truncate">{order.user?.email}</p>
                      </td>
                      <td className="px-4 py-3">{order.orderItems.length}</td>
                      <td className="px-4 py-3 font-semibold whitespace-nowrap">{formatINR(order.totalPrice)}</td>
                      <td className="px-4 py-3">
                        <Payment order={order} />
                      </td>
                      <td className="px-4 py-3">
                        <ItemStatuses items={order.orderItems} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          aria-expanded={open === order._id}
                          aria-label={`Details of order ${shortOrderId(order._id)}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggle(order._id);
                          }}
                          className="p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-700"
                        >
                          <ChevronDown size={18} className={`transition-transform ${open === order._id ? "rotate-180" : ""}`} />
                        </button>
                      </td>
                    </tr>
                    {open === order._id && (
                      <tr className="bg-gray-50/60 dark:bg-gray-900/30">
                        <td colSpan={7} className="px-4 py-4">
                          <OrderDetail order={order} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </Card>

          {/* Phones: one card per order */}
          <div className="md:hidden space-y-3">
            {orders.map((order) => (
              <Card key={order._id} className="p-4 text-sm">
                <button
                  className="w-full text-left"
                  aria-expanded={open === order._id}
                  onClick={() => toggle(order._id)}
                >
                  <div className="flex justify-between items-start gap-2">
                    <div className="min-w-0">
                      <p className="font-mono font-semibold">#{shortOrderId(order._id)}</p>
                      <p className="text-xs text-gray-500">{format(new Date(order.createdAt), "d MMM yyyy, HH:mm")}</p>
                    </div>
                    <p className="font-semibold whitespace-nowrap">{formatINR(order.totalPrice)}</p>
                  </div>
                  <p className="mt-2 truncate">{order.user?.name || "Deleted account"}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <ItemStatuses items={order.orderItems} />
                    {order.isPaid ? <Pill tone="green">Paid</Pill> : <Pill tone="amber">Not paid yet</Pill>}
                    <span className="ml-auto text-xs text-blue-600 dark:text-blue-400">
                      {open === order._id ? "Hide" : "Details"}
                    </span>
                  </div>
                </button>
                {open === order._id && (
                  <div className="mt-4 pt-4 border-t border-gray-100 dark:border-gray-700">
                    <OrderDetail order={order} />
                  </div>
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
