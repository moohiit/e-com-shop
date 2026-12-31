import { apiSlice } from "../../services/apiSlice";

// Leaves out filters that are not set, so they are not sent as "undefined".
const dropEmpty = (params) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ""));

export const orderApi = apiSlice.injectEndpoints({
  endpoints: (builder) => ({
    // ✅ Create Order
    createOrder: builder.mutation({
      query: (orderData) => ({
        url: "/orders",
        method: "POST",
        body: orderData,
      }),
      invalidatesTags: ["Order", "MyOrder", "AdminOrder"],
    }),

    // ✅ Get All Orders (Admin)
    // { page, limit, status, payment: "cod" | "online", q: order number }
    getAllOrders: builder.query({
      query: (params = {}) => ({ url: "/orders", params: dropEmpty(params) }),
      providesTags: ["AdminOrder"],
    }),

    // ✅ Get My Orders
    getMyOrders: builder.query({
      query: ({ page }) => `/orders/myorders?page=${page}`,
      providesTags: ["MyOrder"],
    }),

    // ✅ Get Order By ID
    getOrderById: builder.query({
      query: (id) => `/orders/${id}`,
      providesTags: (result, error, id) => [{ type: "Order", id }],
    }),

    // ✅ Delete Order
    deleteOrder: builder.mutation({
      query: (id) => ({
        url: `/orders/${id}`,
        method: "DELETE",
      }),
      invalidatesTags: (result, error, id) => [
        { type: "Order", id },
        "MyOrder",
        "AdminOrder",
      ],
    }),

    // ✅ Cancel Order Item
    cancelOrderItem: builder.mutation({
      query: ({ id, productId, reason }) => ({
        url: `/orders/${id}/cancel-item`,
        method: "PUT",
        body: { productId, reason },
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: "Order", id },
        "MyOrder",
        "AdminOrder",
        "SellerOrder",
      ],
    }),
  }),
});

export const {
  useCreateOrderMutation,
  useGetAllOrdersQuery,
  useGetMyOrdersQuery,
  useGetOrderByIdQuery,
  useDeleteOrderMutation,
  useCancelOrderItemMutation,
} = orderApi;
