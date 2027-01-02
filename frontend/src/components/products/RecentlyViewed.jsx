import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import Rating from "../common/Rating";
import { PLACEHOLDER_IMAGE } from "../../utils/images";
import { formatINR } from "../../utils/money";
import { displayPricing } from "../../utils/pricing";

function RecentlyViewed() {
  const [items, setItems] = useState([]);

  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem("recentlyViewed") || "[]");
      setItems(stored);
    } catch {
      setItems([]);
    }
  }, []);

  if (items.length === 0) return null;

  return (
    <section className="px-6 py-12 max-w-6xl mx-auto">
      <h2 className="text-2xl font-bold mb-6">Recently Viewed</h2>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
        {items.map((product) => {
          // An entry saved before taxPercentage was kept is compared with its
          // untaxed list price, which can only understate a discount.
          const { price, discountPct } = displayPricing(product);
          return (
            <Link
              key={product._id}
              to={`/product/${product._id}`}
              className="bg-white dark:bg-gray-800 rounded-lg shadow hover:shadow-md transition-shadow overflow-hidden"
            >
              <img
                src={product.images?.[0]?.imageUrl || PLACEHOLDER_IMAGE}
                alt={product.name}
                className="w-full h-32 object-cover"
              />
              <div className="p-2">
                <h3 className="text-xs font-medium truncate">{product.name}</h3>
                <div className="flex items-center gap-1 mt-1">
                  <span className="font-bold text-sm">{formatINR(price)}</span>
                  {discountPct > 0 && (
                    <span className="text-xs text-red-500">{discountPct}%</span>
                  )}
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

export default RecentlyViewed;
