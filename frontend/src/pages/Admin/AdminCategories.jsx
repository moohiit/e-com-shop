import AddCategoryModal from '../../modals/AddCategoryModal';
import CategoryList from '../../components/category/CategoryList';
import { useState } from 'react';
import { useIsDemo } from '../../features/demo/demo';
import DemoNote from '../../components/common/DemoNote';

export default function AdminCategories() {
  const [showModal, setShowModal] = useState(false);
  const isDemo = useIsDemo();

  return (
    <div className="p-6">
      <div className="flex justify-between items-center mb-4">
        <h1 className="text-2xl font-bold">Manage Categories</h1>
        {!isDemo && (
          <button
            onClick={() => setShowModal(true)}
            className="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700"
          >
            + Add Category
          </button>
        )}
      </div>

      {isDemo && (
        <DemoNote className="mb-4">
          The demo admin can open every page and change nothing, so the category tree is read-only
          here.
        </DemoNote>
      )}

      {/* Without isAdmin the list shows no edit, delete or hide buttons. */}
      <CategoryList isAdmin={!isDemo} />

      {showModal && <AddCategoryModal onClose={() => setShowModal(false)} />}
    </div>
  );
}
