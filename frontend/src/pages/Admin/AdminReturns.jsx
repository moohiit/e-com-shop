import { useState } from "react";
import { Link } from "react-router-dom";
import { format } from "date-fns";
import { useGetAllReturnsQuery } from "../../features/returns/returnApiSlice";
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
} from "../../components/common/PanelBits";
import { shortOrderId } from "../../utils/orderId";
import { formatINR } from "../../utils/money";
import { PLACEHOLDER_IMAGE } from "../../utils/images";

const STATUSES = ["Pending", "Approved", "Refunded", "Rejected"];

export default function AdminReturns() {
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const isDemo = useIsDemo();
  const { data, isLoading, isFetching, isError, error } = useGetAllReturnsQuery({ status, page, limit: 20 });

  const counts = data?.counts || {};
  const allCount = Object.values(counts).reduce((a, b) => a + b, 0);
  const tabs = [
    { value: "", label: "All", count: allCount },
    ...STATUSES.map((s) => ({ value: s, label: s, count: counts[s] || 0 })),
  ];
  const returns = data?.returns || [];

  return (
    <div className="p-1 sm:p-2">
      <PageHeader
        title="Returns"
        subtitle="Return requests across every seller. Sellers approve or reject them; approving refunds the buyer."
      />
      {isDemo && (
        <DemoNote className="mb-4">Real customers' names and emails are hidden in the demo.</DemoNote>
      )}

      <div className="mb-4">
        <FilterTabs
          label="Return status"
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
      ) : returns.length === 0 ? (
        <Empty>{status ? `No ${status.toLowerCase()} returns.` : "No return requests yet."}</Empty>
      ) : (
        <div className={`space-y-3 ${isFetching ? "opacity-60 transition-opacity" : ""}`}>
          {returns.map((ret) => (
            <Card key={ret._id} className="p-4">
              <div className="flex gap-3 items-start">
                <img
                  src={ret.product?.images?.[0]?.imageUrl || PLACEHOLDER_IMAGE}
                  alt=""
                  className="w-14 h-14 rounded-lg object-cover bg-gray-100 dark:bg-gray-700 shrink-0"
                  loading="lazy"
                />
                <div className="min-w-0 flex-1 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="font-semibold text-gray-900 dark:text-white">{ret.itemName}</p>
                    <StatusPill status={ret.status} />
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                    {ret.order?._id ? (
                      <Link
                        to={`/admin/orders?q=${shortOrderId(ret.order._id)}`}
                        className="font-mono text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        #{shortOrderId(ret.order._id)}
                      </Link>
                    ) : (
                      "Order removed"
                    )}
                    {" · "}asked {format(new Date(ret.createdAt), "d MMM yyyy")}
                    {ret.resolvedAt ? ` · settled ${format(new Date(ret.resolvedAt), "d MMM yyyy")}` : ""}
                  </p>

                  <dl className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2 text-xs">
                    <div>
                      <dt className="text-gray-500">Buyer</dt>
                      <dd className="truncate">{ret.user?.name || "Deleted account"}</dd>
                    </div>
                    <div>
                      <dt className="text-gray-500">Seller</dt>
                      <dd className="truncate">{ret.seller?.name || "Deleted account"}</dd>
                    </div>
                    <div>
                      <dt className="text-gray-500">Quantity</dt>
                      <dd>{ret.quantity}</dd>
                    </div>
                    <div>
                      <dt className="text-gray-500">Refund</dt>
                      <dd className="font-semibold">{formatINR(ret.refundAmount)}</dd>
                    </div>
                  </dl>

                  <p className="mt-3 text-sm">
                    <span className="text-gray-500">Reason: </span>
                    {ret.reason}
                  </p>
                  {ret.sellerNote && (
                    <p className="mt-1 text-sm">
                      <span className="text-gray-500">Seller's note: </span>
                      {ret.sellerNote}
                    </p>
                  )}
                  {ret.refundId && (
                    <p className="mt-1 text-xs text-gray-500 font-mono break-all">Refund {ret.refundId}</p>
                  )}
                </div>
              </div>
            </Card>
          ))}
          <Pager page={page} totalPages={data?.totalPages} onChange={setPage} />
        </div>
      )}
    </div>
  );
}
