import { useSelector } from "react-redux";
import { Link } from "react-router-dom";
import { AUTHOR_NAME, AUTHOR_URL, REPO_URL } from "../../constants/site";

const linkClass = "font-semibold text-blue-600 dark:text-blue-400 hover:underline";

const BUILT_WITH = [
  {
    title: "Frontend",
    text: "React 19 with Vite, Redux Toolkit and RTK Query for data, Tailwind CSS for styling.",
  },
  {
    title: "Backend",
    text: "Node.js and Express 5 with MongoDB through Mongoose, JWT sessions and Socket.IO for chat.",
  },
  {
    title: "Services",
    text: "Razorpay in test mode for payments, Cloudinary for images, hosted on Render behind Cloudflare.",
  },
];

function About() {
  const user = useSelector((state) => state.auth.user);
  return (
    <div className="bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100">
      {/* Hero Section */}
      <section className="px-6 py-16 text-center">
        <h1 className="text-4xl font-bold mb-4">About ShopEase</h1>
        <p className="max-w-2xl mx-auto text-lg text-gray-600 dark:text-gray-300">
          <span className="font-semibold text-blue-600 dark:text-blue-400">ShopEase</span> is a
          portfolio project: a multi-vendor marketplace with a storefront, a seller panel and an
          admin panel. It works end to end, but it is not a real shop. The products are samples,
          payments run in test mode and nothing is shipped.
        </p>
      </section>

      {/* What it does */}
      <section className="px-6 py-12 bg-gray-50 dark:bg-gray-800">
        <div className="max-w-5xl mx-auto text-center">
          <h2 className="text-2xl font-bold mb-4">What it does</h2>
          <p className="text-gray-700 dark:text-gray-300">
            Shoppers browse, search, keep a cart and a wishlist, check out with cash on delivery or
            Razorpay, and track, cancel or return their orders. Sellers list products, manage stock,
            fulfil orders and answer returns. Admins look after users, products, categories and
            seller applications.
          </p>
        </div>
      </section>

      {/* Built with */}
      <section className="px-6 py-12">
        <div className="max-w-6xl mx-auto grid md:grid-cols-3 gap-8 text-center">
          {BUILT_WITH.map((item) => (
            <div key={item.title} className="p-6 rounded-lg shadow bg-white dark:bg-gray-800">
              <h3 className="text-xl font-semibold mb-2">{item.title}</h3>
              <p className="text-gray-600 dark:text-gray-300">{item.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Who built it */}
      <section className="px-6 py-12 bg-gray-50 dark:bg-gray-800">
        <div className="max-w-3xl mx-auto text-center">
          <h2 className="text-2xl font-bold mb-4">Who built it</h2>
          <p className="text-gray-700 dark:text-gray-300">
            ShopEase was designed and built by{" "}
            <a href={AUTHOR_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>
              {AUTHOR_NAME}
            </a>
            . The source code is public on{" "}
            <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className={linkClass}>
              GitHub
            </a>
            . Sample product photos are from Unsplash.
          </p>
        </div>
      </section>

      {/* Call to Action */}
      <section className="px-6 py-12 text-center">
        <h2 className="text-2xl font-bold mb-4">Try it</h2>
        <p className="mb-6 text-gray-700 dark:text-gray-300">
          {user
            ? "You are signed in. Head to the shop, or use the contact form to say what you think."
            : "The login page has one-click demo accounts for a shopper, a seller and an admin."}
        </p>
        <Link
          to={user ? "/products" : "/auth/login"}
          className="inline-block px-6 py-3 bg-blue-600 text-white rounded-lg shadow hover:bg-blue-700 transition"
        >
          {user ? "Go to the shop" : "Open the demo"}
        </Link>
      </section>
    </div>
  );
}

export default About;
