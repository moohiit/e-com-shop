import { apiSlice } from "../../services/apiSlice";

export const sellerOrderApiSlice = apiSlice.injectEndpoints({
  endpoints: (builder) => ({
    // ✅ QUERY: Fetch all seller orders
    getSellerOrders: builder.query({
      query: ({ page }) => `/seller-orders?page=${page}`,
      providesTags: ["SellerOrder"],
    }),

    // ✅ QUERY: Fetch single seller order by ID
    getSellerOrderById: builder.query({
      query: (id) => `/seller-orders/${id}`,
      providesTags: (result, error, id) => [{ type: "SellerOrder", id }],
    }),

    // ✅ MUTATION: Update seller order item status
    updateSellerOrderItemStatus: builder.mutation({
      // carrier and trackingNumber are optional, used with "Shipped"
      query: ({ id, productId, status, carrier, trackingNumber }) => ({
        url: `/seller-orders/${id}/item-status`,
        method: "PUT",
        body: { productId, status, carrier, trackingNumber },
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: "SellerOrder", id },
        "SellerOrder",
        "Order",
      ],
    }),

    // ✅ QUERY: Fetch seller dashboard analytics
    getSellerDashboard: builder.query({
      query: () => "/seller-orders/dashboard",
      providesTags: ["SellerOrder"],
    }),

    // Earnings worked out from delivered lines, less refunds
    getSellerEarnings: builder.query({
      query: () => "/seller-orders/earnings",
      providesTags: ["SellerOrder", "Return"],
    }),

    // ✅ MUTATION: Cancel a seller order item
    cancelSellerOrderItem: builder.mutation({
      query: ({ id, productId, reason }) => ({
        url: `/seller-orders/${id}/cancel-item`,
        method: "PUT",
        body: { productId, reason },
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: "SellerOrder", id },
        "SellerOrder",
        "Order",
      ],
    }),
  }),
});

export const {
  useGetSellerOrdersQuery,
  useGetSellerOrderByIdQuery,
  useGetSellerDashboardQuery,
  useGetSellerEarningsQuery,
  useUpdateSellerOrderItemStatusMutation,
  useCancelSellerOrderItemMutation,
} = sellerOrderApiSlice;
