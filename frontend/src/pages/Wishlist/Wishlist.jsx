import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  removeFromWishlist,
  setWishlistFromServer,
} from "../../features/wishlist/wishlistSlice";
import {
  useGetWishlistQuery,
  useAddToWishlistApiMutation,
  useRemoveFromWishlistApiMutation,
} from "../../features/wishlist/wishlistApiSlice";
import { addItem } from "../../features/cart/cartSlice";
import { toast } from "react-hot-toast";
import { Link } from "react-router-dom";
import { Loader2, Heart } from "lucide-react";
import { PLACEHOLDER_IMAGE } from "../../utils/images";
import { formatINR } from "../../utils/money";

function Wishlist() {
  const dispatch = useDispatch();
  const localWishlist = useSelector((state) => state.wishlist);
  const { user } = useSelector((state) => state.auth);

  const { data: serverData, isLoading } = useGetWishlistQuery(undefined, {
    skip: !user,
  });
  const [addToApi] = useAddToWishlistApiMutation();
  const [removeFromApi] = useRemoveFromWishlistApiMutation();

  // Sync server wishlist to Redux on load
  useEffect(() => {
    if (user && serverData?.products) {
      dispatch(setWishlistFromServer(serverData.products));

      // Push any local-only items to the server
      const serverIds = new Set(serverData.products.map((p) => p._id));
      for (const item of localWishlist) {
        if (!serverIds.has(item._id)) {
          addToApi(item._id).catch(() => {});
        }
      }
    }
    // Only run when server data arrives
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverData]);

  const wishlist = user ? serverData?.products || localWishlist : localWishlist;

  const handleMoveToCart = (product) => {
    const finalPrice =
      product.finalPrice ||
      product.basePrice *
        (1 - product.discountPercentage / 100) *
        (1 + product.taxPercentage / 100);

    dispatch(
      addItem({
        ...product,
        price: finalPrice,
        actualPrice: product.basePrice,
      })
    );

    handleRemove(product._id);
    toast.success("Moved to cart");
  };

  const handleRemove = async (productId) => {
    dispatch(removeFromWishlist(productId));
    if (user) {
      try {
        await removeFromApi(productId).unwrap();
      } catch {
        // Already removed locally
      }
    }
    toast.success("Removed from wishlist");
  };

  if (isLoading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin" />
      </div>
    );
  }

  if (!wishlist?.length) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-4">
        <Heart size={48} className="text-gray-300" />
        <p className="text-lg text-gray-500">Your wishlist is empty.</p>
        <Link
          to="/products"
          className="text-blue-600 hover:underline"
        >
          Browse Products
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto p-4">
      <h2 className="text-3xl font-bold mb-6">
        Your Wishlist ({wishlist.length})
      </h2>

      <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-6">
        {wishlist.map((item) => {
          const finalPrice =
            item.finalPrice ||
            item.basePrice *
              (1 - item.discountPercentage / 100) *
              (1 + item.taxPercentage / 100);

          return (
            <div
              key={item._id}
              className="bg-white dark:bg-gray-800 rounded-lg overflow-hidden shadow-md flex flex-col"
            >
              <Link to={`/product/${item._id}`}>
                <img
                  src={item.images?.[0]?.imageUrl || PLACEHOLDER_IMAGE}
                  alt={item.name}
                  className="w-full h-48 object-cover"
                />
              </Link>

              <div className="p-4 flex flex-col flex-grow">
                <h3 className="font-semibold text-lg mb-1">{item.name}</h3>

                {item.categories?.length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-1">
                    {item.categories.slice(0, 2).map((category) => (
                      <span
                        key={category._id}
                        className="text-xs bg-gray-100 dark:bg-gray-700 px-2 py-1 rounded"
                      >
                        {category.name}
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex justify-between items-center mb-4">
                  {item.discountPercentage > 0 ? (
                    <div className="flex gap-2 items-center">
                      <span className="text-lg font-bold text-red-500">
                        {formatINR(finalPrice)}
                      </span>
                      <span className="text-sm text-gray-500 line-through">
                        {formatINR(item.basePrice)}
                      </span>
                      <span className="text-xs bg-red-100 text-red-800 px-1.5 py-0.5 rounded">
                        {Math.round(item.discountPercentage)}% OFF
                      </span>
                    </div>
                  ) : (
                    <span className="text-lg font-bold">
                      {formatINR(finalPrice)}
                    </span>
                  )}
                </div>

                <div className="mb-3">
                  {item.stock > 0 ? (
                    <span className="text-sm text-green-600">
                      In Stock ({item.stock} available)
                    </span>
                  ) : (
                    <span className="text-sm text-red-600">Out of Stock</span>
                  )}
                </div>

                <div className="mt-auto flex gap-2">
                  <button
                    onClick={() => handleMoveToCart(item)}
                    className="flex-1 bg-blue-600 text-white py-2 rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50"
                    disabled={item.stock <= 0}
                  >
                    {item.stock <= 0 ? "Out of Stock" : "Add to Cart"}
                  </button>
                  <button
                    onClick={() => handleRemove(item._id)}
                    className="flex-1 bg-red-500 text-white py-2 rounded-lg hover:bg-red-600 transition-colors"
                  >
                    Remove
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default Wishlist;
