/**
 * The short order number shown to people. It is the end of the order's id:
 * the start is a timestamp, which is the same for orders placed in the same
 * second, while the end always differs.
 */
export const shortOrderId = (id) => String(id || "").slice(-8).toUpperCase();
