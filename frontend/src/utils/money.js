// One way to show an amount of money everywhere on the site: Indian digit
// grouping and two decimals, e.g. ₹1,23,456.00.
const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const formatINR = (amount) => inr.format(Number(amount) || 0);

/** The same without decimals, for totals in summary cards. */
const inrWhole = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

export const formatINRWhole = (amount) => inrWhole.format(Math.round(Number(amount) || 0));
