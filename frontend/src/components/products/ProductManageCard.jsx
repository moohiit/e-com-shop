import { Pencil, Trash2 } from "lucide-react";
import { PLACEHOLDER_IMAGE } from "../../utils/images";
import { formatINR } from "../../utils/money";
import { displayPricing } from "../../utils/pricing";

/**
 * A product as one card, for the product tables of the seller and admin panels
 * on screens too narrow for their nine columns.
 */
export default function ProductManageCard({
  product,
  onEdit,
  onDelete,
  onToggle,
  disabled = false,
  disabledHint,
  showSeller = false,
}) {
  const image = product.images?.[0]?.imageUrl || PLACEHOLDER_IMAGE;
  const { listPrice, hasDiscount: discounted } = displayPricing(product);

  return (
    <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 p-3 text-sm">
      <div className="flex gap-3">
        <img
          src={image}
          alt=""
          className="w-20 h-20 rounded-lg object-cover bg-gray-100 dark:bg-gray-700 shrink-0"
          loading="lazy"
        />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-gray-900 dark:text-white line-clamp-2">{product.name}</p>
          {product.isDemoDraft && (
            <span className="inline-block mt-1 text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
              Hidden draft
            </span>
          )}
          <p className="mt-1">
            <span className="font-semibold">{formatINR(product.finalPrice)}</span>
            {discounted && (
              <span className="ml-2 text-xs text-gray-400 line-through">{formatINR(listPrice)}</span>
            )}
          </p>
          <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
            {[product.brand, product.categories?.map((c) => c.name).join(", ")].filter(Boolean).join(" · ")}
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
        <span
          className={`px-2 py-0.5 rounded-full ${
            product.stock === 0
              ? "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300"
              : "bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200"
          }`}
        >
          {product.stock} in stock
        </span>
        <span
          className={`px-2 py-0.5 rounded-full ${
            product.isActive
              ? "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300"
              : "bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-300"
          }`}
        >
          {product.isActive ? "Active" : "Inactive"}
        </span>
        {showSeller && (
          <span className="text-gray-500 truncate">by {product.seller?.name || "unknown seller"}</span>
        )}
      </div>

      <div className="mt-3 flex gap-2" title={disabled ? disabledHint : undefined}>
        <button
          onClick={() => onEdit(product)}
          disabled={disabled}
          className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg border border-blue-200 text-blue-600 dark:border-blue-900 dark:text-blue-300 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Pencil size={14} /> Edit
        </button>
        <button
          onClick={() => onToggle(product._id)}
          disabled={disabled}
          className="flex-1 px-3 py-2 rounded-lg border border-green-200 text-green-700 dark:border-green-900 dark:text-green-300 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {product.isActive ? "Deactivate" : "Activate"}
        </button>
        <button
          onClick={() => onDelete(product._id)}
          disabled={disabled}
          aria-label={`Delete ${product.name}`}
          className="px-3 py-2 rounded-lg border border-red-200 text-red-600 dark:border-red-900 dark:text-red-300 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}
