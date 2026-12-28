import { FlaskConical } from "lucide-react";

// The site takes payments with Razorpay test keys, so a visitor needs
// Razorpay's own test details to finish a payment. They are published at:
//   card: https://razorpay.com/docs/payments/payments/test-card-details/
//         (domestic Visa 4100 2800 0000 1007, "a random CVV and any future date")
//   UPI:  https://razorpay.com/docs/payments/payments/test-upi-details/
//         (success@razorpay: "The payment is successful.")
const TEST_CARD = "4100 2800 0000 1007";
const TEST_UPI = "success@razorpay";

/** True when the Razorpay key built into the app is a test key. */
const isRazorpayTestMode = () =>
  String(import.meta.env.VITE_RAZORPAY_KEY_ID || "").startsWith("rzp_test_");

const Code = ({ children }) => (
  <code className="px-1.5 py-0.5 rounded bg-white dark:bg-gray-900 border border-indigo-200 dark:border-indigo-800 font-mono text-[13px] select-all whitespace-nowrap">
    {children}
  </code>
);

/** Shown next to online payment while the store runs on Razorpay test keys. */
const RazorpayTestNote = ({ className = "" }) => {
  if (!isRazorpayTestMode()) return null;

  return (
    <div
      className={`rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-900/20 p-4 text-sm text-indigo-900 dark:text-indigo-100 ${className}`}
    >
      <p className="font-semibold flex items-center gap-1.5">
        <FlaskConical size={15} aria-hidden="true" />
        Test payment: no real money moves
      </p>
      <p className="mt-1.5 leading-relaxed">
        In the Razorpay window, pay with test card <Code>{TEST_CARD}</Code> (any
        future expiry date, any CVV) or UPI ID <Code>{TEST_UPI}</Code>.
      </p>
    </div>
  );
};

export default RazorpayTestNote;
