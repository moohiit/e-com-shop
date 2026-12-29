import React from 'react';
import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { FiShoppingBag, FiTruck, FiShield, FiTrendingUp, FiPackage } from 'react-icons/fi';
import { ArrowRight, Loader2, Sparkles } from 'lucide-react';
import { MotionConfig } from 'framer-motion';
import Hero3D from '../../components/home/Hero3D';
import Reveal from '../../components/home/Reveal';
import RecentlyViewed from '../../components/products/RecentlyViewed';
import ProductCard from '../../components/products/ProductCard';
import { useFetchCategoriesQuery } from '../../features/category/categoryApiSlice';
import { useFetchAllProductsQuery } from '../../features/products/productApiSlice';
import { usePurchaseMode } from '../../hooks/usePurchaseMode';
import { FREE_SHIPPING_THRESHOLD, FLAT_SHIPPING_FEE } from '../../utils/pricing';
import { AUTHOR_NAME, AUTHOR_URL, REPO_URL } from '../../constants/site';

function Home() {
  const user = useSelector((state) => state.auth.user);
  const role = user?.role;
  const userName = user?.name || 'Guest';
  const [purchaseMode] = usePurchaseMode();
  // Sellers/admins see a trimmed storefront preview unless they switch into purchase mode
  const showBuyerSections = !role || role === 'user' || purchaseMode;

  // Live data — categories and most-popular products
  const {
    data: categoryData,
    isLoading: categoriesLoading,
    isError: categoriesError,
  } = useFetchCategoriesQuery();

  const {
    data: featuredData,
    isLoading: featuredLoading,
    isError: featuredError,
  } = useFetchAllProductsQuery({ sort: 'popular', limit: 8, page: 1 });

  // Show only top-level categories on the landing page (no parents)
  const allCategories = categoryData?.categories || [];
  const topCategories = allCategories
    .filter((c) => !c.parents || c.parents.length === 0)
    .slice(0, 8);
  const featuredProducts = (featuredData?.products || []).slice(0, 8);

  return (
    <MotionConfig reducedMotion="user">
    <div className="bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 min-h-screen">
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-br from-blue-600 via-indigo-600 to-violet-700 text-white dark:from-blue-800 dark:via-indigo-800 dark:to-violet-900">
        {/* Soft colour pools and a faint dot grid behind the content. */}
        <div aria-hidden className="pointer-events-none absolute -left-24 -top-32 h-96 w-96 rounded-full bg-sky-400/30 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-40 right-0 h-[28rem] w-[28rem] rounded-full bg-fuchsia-500/25 blur-3xl" />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.15] [background-image:radial-gradient(rgba(255,255,255,0.9)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:linear-gradient(to_bottom,black,transparent)]"
        />

        <div className="relative mx-auto grid max-w-6xl items-center gap-4 px-6 pb-14 pt-8 md:pb-20 md:pt-12 lg:grid-cols-[1.05fr_1fr]">
          <div className="text-center lg:text-left">
            <Reveal>
              <span className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-3 py-1 text-xs font-medium backdrop-blur">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-yellow-300" />
                Portfolio demo · shopper, seller and admin
              </span>
            </Reveal>
            <Reveal delay={0.05}>
              <h1 className="mt-5 text-4xl font-extrabold leading-[1.05] tracking-tight md:text-5xl xl:text-6xl">
                Shop, sell and run a store
                <span className="block bg-gradient-to-r from-yellow-200 via-yellow-300 to-amber-300 bg-clip-text text-transparent">
                  in one place.
                </span>
              </h1>
            </Reveal>
            <Reveal delay={0.1}>
              <p className="mx-auto mt-5 max-w-xl text-lg text-blue-50/90 md:text-xl lg:mx-0">
                Welcome to ShopEase, a working marketplace with sample products:
                check out with a Razorpay test payment, manage stock as a seller,
                or look after the whole store as an admin.
              </p>
            </Reveal>
            <Reveal delay={0.15} className="mt-8 flex flex-col justify-center gap-3 sm:flex-row lg:justify-start">
              {showBuyerSections && (
                <Link
                  to="/products"
                  className="group inline-flex items-center justify-center rounded-xl bg-yellow-400 px-7 py-3 font-semibold text-gray-900 shadow-lg shadow-yellow-500/30 transition-all duration-300 hover:-translate-y-0.5 hover:bg-yellow-300"
                >
                  <FiShoppingBag className="mr-2" />
                  Shop Now
                  <ArrowRight className="ml-2 h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </Link>
              )}
              {!role && (
                <Link
                  to="/auth/login"
                  className="inline-flex items-center justify-center rounded-xl border border-white/40 bg-white/10 px-7 py-3 font-semibold backdrop-blur transition-all duration-300 hover:bg-white hover:text-indigo-700"
                >
                  <Sparkles className="mr-2 h-4 w-4" />
                  Try a demo account
                </Link>
              )}
            </Reveal>
            <Reveal delay={0.2}>
              <ul className="mt-8 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-blue-50/85 lg:justify-start">
                <li className="inline-flex items-center gap-2">
                  <FiTruck /> Free delivery over ₹{FREE_SHIPPING_THRESHOLD}
                </li>
                <li className="inline-flex items-center gap-2">
                  <FiShield /> Test payments only
                </li>
                <li className="inline-flex items-center gap-2">
                  <FiPackage /> 7-day returns
                </li>
              </ul>
            </Reveal>
          </div>

          <Hero3D className="order-first mx-auto aspect-square w-full max-w-[15rem] sm:max-w-xs lg:order-none lg:max-w-none" />
        </div>
      </section>

      {/* Role-based Section */}
      <section className="px-6 py-16 max-w-6xl mx-auto space-y-8">
        {role === 'admin' && (
          <div className="bg-gradient-to-r from-indigo-500 to-purple-600 dark:from-indigo-700 dark:to-purple-800 text-white p-8 rounded-xl shadow-xl">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
              <div>
                <h2 className="text-3xl font-bold mb-2">Admin Dashboard</h2>
                <p className="text-indigo-100 max-w-2xl">
                  Manage the entire platform - from products and users to analytics and system settings.
                </p>
              </div>
              <Link
                to="/admin/dashboard"
                className="inline-flex items-center bg-white text-indigo-600 hover:bg-gray-100 px-6 py-3 rounded-lg font-medium shadow transition-all"
              >
                Go to Admin Panel
                <svg className="w-4 h-4 ml-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M14 5l7 7m0 0l-7 7m7-7H3"></path>
                </svg>
              </Link>
            </div>
          </div>
        )}

        {role === 'seller' && (
          <div className="bg-gradient-to-r from-amber-500 to-orange-500 dark:from-amber-600 dark:to-orange-600 text-white p-8 rounded-xl shadow-xl">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
              <div>
                <h2 className="text-3xl font-bold mb-2">Seller Center</h2>
                <p className="text-amber-100 max-w-2xl">
                  Grow your business with powerful tools to manage products, orders, and analytics.
                </p>
              </div>
              <div className="space-x-4">
                <Link
                  to="/seller/products"
                  className="inline-flex items-center bg-white text-amber-600 hover:bg-gray-100 px-6 py-3 rounded-lg font-medium shadow transition-all"
                >
                  Manage Products
                </Link>
                <Link
                  to="/seller/dashboard"
                  className="inline-flex items-center bg-transparent border-2 border-white hover:bg-white hover:text-amber-600 px-6 py-3 rounded-lg font-medium transition-all"
                >
                  View Analytics
                </Link>
              </div>
            </div>
          </div>
        )}

        {role === 'user' && (
          <div className="bg-gradient-to-r from-green-500 to-teal-500 dark:from-green-600 dark:to-teal-600 text-white p-8 rounded-xl shadow-xl">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
              <div>
                <h2 className="text-3xl font-bold mb-2">Welcome back, {userName}!</h2>
                <p className="text-green-100 max-w-2xl">
                  Pick up where you left off: your orders, or the latest additions to the catalogue.
                </p>
              </div>
              <div className="space-x-4">
                <Link
                  to="/my-orders"
                  className="inline-flex items-center bg-white text-green-600 hover:bg-gray-100 px-6 py-3 rounded-lg font-medium shadow transition-all"
                >
                  Your Orders
                </Link>
                <Link
                  to="/products"
                  className="inline-flex items-center bg-transparent border-2 border-white hover:bg-white hover:text-green-600 px-6 py-3 rounded-lg font-medium transition-all"
                >
                  New Arrivals
                </Link>
              </div>
            </div>
          </div>
        )}

        {!role && (
          <div className="bg-gradient-to-r from-gray-600 to-gray-700 dark:from-gray-700 dark:to-gray-800 text-white p-8 rounded-xl shadow-xl">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
              <div>
                <h2 className="text-3xl font-bold mb-2">Join ShopEase Today</h2>
                <p className="text-gray-200 max-w-2xl">
                  Create an account to save addresses, keep a wishlist and follow your orders, or try a demo account first.
                </p>
              </div>
              <div className="space-x-4">
                <Link
                  to="/auth/register"
                  className="inline-flex items-center bg-blue-500 hover:bg-blue-600 px-6 py-3 rounded-lg font-medium shadow transition-all"
                >
                  Sign Up Free
                </Link>
                <Link
                  to="/auth/login"
                  className="inline-flex items-center bg-transparent border-2 border-white hover:bg-white hover:text-gray-800 px-6 py-3 rounded-lg font-medium transition-all"
                >
                  Login
                </Link>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Categories Section — buyer-only */}
      {showBuyerSections && (
      <section className="px-6 py-16 max-w-6xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <h2 className="text-2xl md:text-3xl font-bold">Shop by Category</h2>
          <Link to="/products" className="text-blue-600 dark:text-blue-400 hover:underline">
            View all categories
          </Link>
        </div>

        {categoriesLoading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
          </div>
        ) : categoriesError ? (
          <p className="text-center text-red-500 py-12">
            Failed to load categories. Please try again later.
          </p>
        ) : topCategories.length === 0 ? (
          <p className="text-center text-gray-500 py-12">No categories yet.</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4 sm:gap-6">
            {topCategories.map((category) => (
              <Link
                key={category._id}
                to={`/products?category=${encodeURIComponent(category.slug || category.name)}`}
                className="group relative overflow-hidden rounded-xl shadow-md hover:shadow-lg transition-all duration-300 bg-gray-100 dark:bg-gray-800"
              >
                {category.image?.imageUrl ? (
                  <img
                    src={category.image.imageUrl}
                    alt={category.name}
                    className="w-full h-40 md:h-48 object-cover transition-transform duration-500 group-hover:scale-110"
                  />
                ) : (
                  <div className="w-full h-40 md:h-48 flex items-center justify-center bg-gradient-to-br from-blue-500 to-purple-600">
                    <FiPackage className="w-12 h-12 text-white opacity-80" />
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent flex items-end p-4">
                  <h3 className="text-white text-lg font-semibold capitalize">{category.name}</h3>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
      )}

      {/* Featured Products — buyer-only */}
      {showBuyerSections && (
      <section className="px-6 py-16 bg-gray-50 dark:bg-gray-800">
        <div className="max-w-6xl mx-auto">
          <div className="flex justify-between items-center mb-8">
            <h2 className="text-2xl md:text-3xl font-bold">Featured Products</h2>
            <Link to="/products" className="text-blue-600 dark:text-blue-400 hover:underline">
              View all products
            </Link>
          </div>

          {featuredLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
            </div>
          ) : featuredError ? (
            <p className="text-center text-red-500 py-12">
              Failed to load products. Please try again later.
            </p>
          ) : featuredProducts.length === 0 ? (
            <p className="text-center text-gray-500 py-12">No products available yet.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
              {featuredProducts.map((product) => (
                <ProductCard key={product._id} product={product} />
              ))}
            </div>
          )}
        </div>
      </section>
      )}

      {/* Recently Viewed — buyer-only */}
      {showBuyerSections && <RecentlyViewed />}

      {/* What a visitor can try */}
      <section className="px-6 py-16 max-w-6xl mx-auto">
        <h2 className="text-2xl md:text-3xl font-bold text-center mb-3">Three sides of one store</h2>
        <p className="text-center text-gray-600 dark:text-gray-300 max-w-2xl mx-auto mb-12">
          ShopEase is a portfolio project: a working marketplace with sample products. Nothing is
          really sold or shipped, so try everything.
        </p>
        <div className="grid md:grid-cols-3 gap-8">
          {[
            {
              icon: FiShoppingBag,
              title: 'Shop',
              text: 'Browse and search the catalogue, fill a cart, check out with cash on delivery or a Razorpay test payment, then track, cancel or return the order.',
            },
            {
              icon: FiTrendingUp,
              title: 'Sell',
              text: 'List products, keep an eye on stock, move orders from processing to delivered, answer return requests and watch sales on a dashboard.',
            },
            {
              icon: FiShield,
              title: 'Run the store',
              text: 'Review users, products, categories and seller applications from the admin panel, with store-wide revenue and order charts.',
            },
          ].map(({ icon: Icon, title, text }, i) => (
            <Reveal key={title} delay={i * 0.06} className="bg-white dark:bg-gray-700 p-6 rounded-xl shadow-md transition-transform duration-300 hover:-translate-y-1">
              <div className="w-12 h-12 bg-blue-100 dark:bg-blue-900 rounded-full flex items-center justify-center mb-4">
                <Icon className="w-6 h-6 text-blue-600 dark:text-blue-400" />
              </div>
              <h3 className="font-semibold text-lg mb-2">{title}</h3>
              <p className="text-gray-600 dark:text-gray-300">{text}</p>
            </Reveal>
          ))}
        </div>
        {!role && (
          <p className="text-center mt-10">
            <Link
              to="/auth/login"
              className="inline-flex items-center justify-center bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-lg font-medium shadow transition-colors"
            >
              Try a demo account, no sign-up
            </Link>
          </p>
        )}
      </section>

      {/* Features Section */}
      <section className="px-6 py-16 bg-gray-100 dark:bg-gray-800">
        <div className="max-w-6xl mx-auto">
          <h2 className="text-2xl md:text-3xl font-bold text-center mb-12">How it works here</h2>
          <div className="grid md:grid-cols-3 gap-8">
            <div className="text-center p-6 bg-white dark:bg-gray-700 rounded-xl shadow-sm hover:shadow-md transition-shadow">
              <div className="w-16 h-16 bg-blue-100 dark:bg-blue-900 rounded-full flex items-center justify-center mx-auto mb-4">
                <FiTruck className="w-8 h-8 text-blue-600 dark:text-blue-400" />
              </div>
              <h3 className="font-semibold text-lg mb-2">Free delivery over ₹{FREE_SHIPPING_THRESHOLD}</h3>
              <p className="text-gray-600 dark:text-gray-300">
                Smaller orders add a flat ₹{FLAT_SHIPPING_FEE} delivery fee. The server works out every total.
              </p>
            </div>
            <div className="text-center p-6 bg-white dark:bg-gray-700 rounded-xl shadow-sm hover:shadow-md transition-shadow">
              <div className="w-16 h-16 bg-green-100 dark:bg-green-900 rounded-full flex items-center justify-center mx-auto mb-4">
                <FiShield className="w-8 h-8 text-green-600 dark:text-green-400" />
              </div>
              <h3 className="font-semibold text-lg mb-2">Test payments only</h3>
              <p className="text-gray-600 dark:text-gray-300">
                Online payments run through Razorpay in test mode, so no real money moves.
              </p>
            </div>
            <div className="text-center p-6 bg-white dark:bg-gray-700 rounded-xl shadow-sm hover:shadow-md transition-shadow">
              <div className="w-16 h-16 bg-purple-100 dark:bg-purple-900 rounded-full flex items-center justify-center mx-auto mb-4">
                <FiPackage className="w-8 h-8 text-purple-600 dark:text-purple-400" />
              </div>
              <h3 className="font-semibold text-lg mb-2">7-day returns</h3>
              <p className="text-gray-600 dark:text-gray-300">
                Cancel before an item ships, or ask for a return within a week of delivery.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="px-6 py-20 bg-gradient-to-r from-blue-600 to-purple-600 dark:from-blue-700 dark:to-purple-700 text-white text-center">
        <div className="max-w-4xl mx-auto">
          <h2 className="text-3xl md:text-4xl font-bold mb-6">Have a look around</h2>
          <p className="text-xl mb-8 opacity-90">
            Built by{' '}
            <a href={AUTHOR_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
              {AUTHOR_NAME}
            </a>{' '}
            with React, Express and MongoDB. The code is on{' '}
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
              GitHub
            </a>
            .
          </p>
          <div className="flex flex-col sm:flex-row justify-center gap-4">
            {showBuyerSections && (
              <Link
                to="/products"
                className="inline-flex items-center justify-center bg-white text-blue-600 hover:bg-gray-100 px-8 py-4 rounded-lg font-bold text-lg shadow-xl transform hover:scale-105 transition-all duration-300"
              >
                <FiShoppingBag className="mr-2" />
                Start Shopping
              </Link>
            )}
            {!role && (
              <Link
                to="/auth/register"
                className="inline-flex items-center justify-center bg-transparent border-2 border-white hover:bg-white hover:text-blue-600 px-8 py-4 rounded-lg font-bold text-lg transition-all duration-300"
              >
                Create Free Account
              </Link>
            )}
          </div>
        </div>
      </section>
    </div>
    </MotionConfig>
  );
}

export default Home;