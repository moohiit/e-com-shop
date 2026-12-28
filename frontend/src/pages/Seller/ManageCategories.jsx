import CategoryList from '../../components/category/CategoryList';

// Sellers pick from these categories when they list a product. Adding,
// renaming and hiding categories is done by the store admin.
export default function ManageCategoryPage() {
  return (
    <div className="p-6 bg-white dark:bg-gray-900 rounded-xl shadow-md">
      <div className="mb-4">
        <h1 className="text-2xl font-bold text-gray-800 dark:text-white">
          Categories
        </h1>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
          These are the categories you can list products under. The store
          admin manages this list.
        </p>
      </div>

      <CategoryList />
    </div>
  );
}
