import { useState } from "react";
import ProductManageCard from "../../components/products/ProductManageCard";
import {
  useFetchAllProductsSellerQuery,
  useDeleteProductMutation,
  useToggleProductMutation,
} from "../../features/products/productApiSlice";
import { Loader2, Pencil, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import ImageSlider from "../../components/common/ImageSlider";
import { toast } from "react-hot-toast";
import EditProductModal from "../../modals/EditProductModal";
import { setSelectedProduct } from "../../features/products/productSlice";
import { useDispatch } from "react-redux";
import { useIsDemo, DEMO_HINT } from "../../features/demo/demo";
import DemoNote from "../../components/common/DemoNote";
import { formatINR } from "../../utils/money";

function ManageProducts() {
  const dispatch = useDispatch();
  const [filters, setFilters] = useState({
    search: "",
    category: "",
    brand: "",
    minPrice: "",
    maxPrice: "",
    sort: "latest",
    page: 1,
    limit: 10,
  });
  const [showEditModal, setShowEditModal] = useState(false);
  const isDemo = useIsDemo();
  // The demo seller can change only the products it added itself.
  const locked = (product) => isDemo && !product.isDemoDraft;

  const { data, isLoading, isError, refetch } =
    useFetchAllProductsSellerQuery(filters);
  const [deleteProduct] = useDeleteProductMutation();
  const [toggleProduct] = useToggleProductMutation();

  const handleInputChange = (e) => {
    const { name, value } = e.target;

    // Remove empty values from filters
    setFilters((prev) => {
      const newFilters = {
        ...prev,
        [name]: value,
        page: 1,
      };

      // Remove empty string values
      Object.keys(newFilters).forEach(key => {
        if (newFilters[key] === "") {
          delete newFilters[key];
        }
      });

      return newFilters;
    });
    
    refetch();
  };

  const handleEditProduct = (product) => {
    dispatch(setSelectedProduct(product));
    setShowEditModal(true);
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Are you sure you want to delete this product?"))
      return;
    try {
      const response = await deleteProduct(id).unwrap();
      if (response.success) {
        toast.success(response.message || "Product deleted..");
        refetch();
      }
    } catch (err) {
      toast.error(err?.data?.message || "Delete failed");
    }
  };

  const handleProductStatus = async (id) => {
    if (!window.confirm("Are you sure you want to change product status?"))
      return;
    try {
      const response = await toggleProduct(id).unwrap();
      if (response.success) {
        toast.success(response.message);
        refetch();
      }
    } catch (err) {
      toast.error(err?.data?.message || "Status change failed");
    }
  };

  return (
    <div className="p-4 bg-white dark:bg-gray-900 rounded-xl shadow-md">
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-xl font-semibold text-gray-800 dark:text-white">
          Manage Products
        </h2>
        <Link
          to="/seller/add-product"
          className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700"
        >
          Add Product
        </Link>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        <input
          type="text"
          name="search"
          placeholder="Search"
          value={filters.search}
          onChange={handleInputChange}
          className="input-field w-48"
        />
        <input
          type="text"
          name="brand"
          placeholder="Brand"
          value={filters.brand}
          onChange={handleInputChange}
          className="input-field w-48"
        />
        <input
          type="number"
          name="minPrice"
          placeholder="Min Price"
          value={filters.minPrice}
          onChange={handleInputChange}
          className="input-field w-32"
        />
        <input
          type="number"
          name="maxPrice"
          placeholder="Max Price"
          value={filters.maxPrice}
          onChange={handleInputChange}
          className="input-field w-32"
        />
        <select
          name="sort"
          value={filters.sort}
          onChange={handleInputChange}
          className="input-field w-48"
        >
          <option value="latest">Latest</option>
          <option value="price_asc">Price: Low to High</option>
          <option value="price_desc">Price: High to Low</option>
          <option value="popular">Most Popular</option>
        </select>
      </div>

      {isDemo && (
        <DemoNote className="mb-4">
          The sample catalogue is read-only. Products you add are yours to edit and delete; they
          stay hidden from the storefront and are removed for the next visitor.
        </DemoNote>
      )}

      {isLoading && <Loader2 className="animate-spin mx-auto" size={24} />}
      {isError && <p className="text-red-500">Failed to load products.</p>}

      {/* Wide screens: the full table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="min-w-full border divide-y divide-gray-300 dark:divide-gray-700">
          <thead className="bg-gray-100 dark:bg-gray-800">
            <tr>
              <th className="text-left p-2 text-gray-700 dark:text-white">
                Images
              </th>
              <th className="text-left p-2 text-gray-700 dark:text-white">
                Name
              </th>
              <th className="text-left p-2 text-gray-700 dark:text-white">
                Base Price
              </th>
              <th className="text-left p-2 text-gray-700 dark:text-white">
                Final Price
              </th>
              <th className="text-left p-2 text-gray-700 dark:text-white">
                Brand
              </th>
              <th className="text-left p-2 text-gray-700 dark:text-white">
                Categories
              </th>
              <th className="text-left p-2 text-gray-700 dark:text-white">
                Stock
              </th>
              <th className="text-left p-2 text-gray-700 dark:text-white">
                Status
              </th>
              <th className="text-left p-2 text-gray-700 dark:text-white">
                Actions
              </th>
            </tr>
          </thead>
          <tbody>
            {data?.products?.map((product) => (
              <tr key={product._id} className="border-b dark:border-gray-700">
                <td className="p-2 text-gray-800 dark:text-gray-200">
                  <ImageSlider
                    images={product.images}
                    width="100px"
                    height="100px"
                  />
                </td>
                <td className="p-2 text-gray-800 dark:text-gray-200">
                  {product.name}
                  {product.isDemoDraft && (
                    <span className="ml-2 inline-block text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
                      Hidden draft
                    </span>
                  )}
                </td>
                <td className="p-2 text-gray-800 dark:text-gray-200">
                  {formatINR(product.basePrice)}
                </td>
                <td className="p-2 text-gray-800 dark:text-gray-200">
                  {formatINR(product.finalPrice)}
                </td>
                <td className="p-2 text-gray-800 dark:text-gray-200">
                  {product.brand}
                </td>
                <td className="p-2 text-gray-800 dark:text-gray-200">
                  {product.categories?.map(cat => cat.name).join(", ") || "Unknown"}
                </td>
                <td className="p-2 text-gray-800 dark:text-gray-200">
                  {product.stock}
                </td>
                <td className="p-2 text-gray-800 dark:text-gray-200">
                  {product.isActive ? "Active" : "Inactive"}
                </td>
                <td className="p-2 text-gray-800 dark:text-gray-200">
                  <div className="flex items-center gap-2 h-full" title={locked(product) ? DEMO_HINT : undefined}>
                    <button
                      onClick={() => handleEditProduct(product)}
                      disabled={locked(product)}
                      aria-label="Edit product"
                      className="text-blue-500 hover:text-blue-800 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Pencil size={16} />
                    </button>
                    <button
                      onClick={() => handleDelete(product._id)}
                      disabled={locked(product)}
                      aria-label="Delete product"
                      className="text-red-600 hover:text-red-800 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Trash2 size={16} />
                    </button>
                    <button
                      onClick={() => handleProductStatus(product._id)}
                      disabled={locked(product)}
                      className="text-green-600 hover:text-green-800 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {product.isActive ? "Deactivate" : "Activate"}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Phones: one card per product */}
      <div className="md:hidden space-y-3">
        {data?.products?.map((product) => (
          <ProductManageCard
            key={product._id}
            product={product}
            onEdit={handleEditProduct}
            onDelete={handleDelete}
            onToggle={handleProductStatus}
            disabled={locked(product)}
            disabledHint={DEMO_HINT}
            showSeller={false}
          />
        ))}
      </div>

      <div className="flex justify-between items-center mt-4">
        <button
          onClick={() =>
            setFilters((prev) => ({ ...prev, page: prev.page - 1 }))
          }
          disabled={filters.page <= 1}
          className="px-3 py-1 bg-gray-200 dark:bg-gray-700 rounded disabled:opacity-50"
        >
          Previous
        </button>
        <span className="text-gray-700 dark:text-gray-300">
          Page {data?.pagination?.page} of {data?.pagination?.pages}
        </span>
        <button
          onClick={() =>
            setFilters((prev) => ({ ...prev, page: prev.page + 1 }))
          }
          disabled={filters.page >= data?.pagination?.pages}
          className="px-3 py-1 bg-gray-200 dark:bg-gray-700 rounded disabled:opacity-50"
        >
          Next
        </button>
      </div>
      {showEditModal && (
        <EditProductModal onClose={() => setShowEditModal(false)} />
      )}
    </div>
  );
}

export default ManageProducts;