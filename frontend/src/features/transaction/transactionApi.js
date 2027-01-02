import { apiSlice } from "../../services/apiSlice";

export const transactionApiSlice = apiSlice.injectEndpoints({
  endpoints: (builder) => ({
    // Payment-first flow: the server prices the cart, then creates the order once paid
    initiatePayment: builder.mutation({
      query: (data) => ({
        url: "/transactions/initiate",
        method: "POST",
        body: data,
      }),
    }),
    verifyAndCreateOrder: builder.mutation({
      query: (data) => ({
        url: "/transactions/verify-and-create",
        method: "POST",
        body: data,
      }),
      invalidatesTags: ["Order", "SellerOrder", "Transaction", "SellerTransaction", "MyOrder"],
    }),
    getTransactionById: builder.query({
      query: (id) => `/transactions/${id}`,
      providesTags: (result, error, id) => [{ type: "Transaction", id }],
    }),
    getAllUserTransactions: builder.query({
      query: () => "/transactions",
      providesTags: ["Transaction"],
    }),
    // { page, limit, status }
    getAllTransactions: builder.query({
      query: ({ page = 1, limit = 25, status } = {}) => ({
        url: "/transactions/admin",
        params: status ? { page, limit, status } : { page, limit },
      }),
      providesTags: ["Transaction"],
    }),
    // Online checkouts that need a person; { all: true } lists every paid one
    getCheckoutIssues: builder.query({
      query: ({ all = false } = {}) => ({
        url: "/transactions/admin/checkouts",
        params: all ? { all: 1 } : {},
      }),
      providesTags: ["Transaction"],
    }),
    // Refunds of cancelled or returned items that need a person; { all: true }
    // lists the latest item refunds of every kind
    getRefundIssues: builder.query({
      query: ({ all = false } = {}) => ({
        url: "/transactions/admin/refunds",
        params: all ? { all: 1 } : {},
      }),
      providesTags: ["Transaction", "Order"],
    }),
    updateTransactionStatus: builder.mutation({
      query: ({ id, status }) => ({
        url: `/transactions/${id}/status`,
        method: "PUT",
        body: { status },
      }),
      invalidatesTags: (result, error, { id }) => [{ type: "Transaction", id }],
    }),
    deleteTransaction: builder.mutation({
      query: (id) => ({
        url: `/transactions/${id}`,
        method: "DELETE",
      }),
      invalidatesTags: (result, error, id) => [{ type: "Transaction", id }],
    }),
    getUserTransactions: builder.query({
      query: (userId) => `/transactions/user/${userId}`,
      providesTags: (result, error, userId) => [
        { type: "Transaction", id: userId },
      ],
    }),
    getSellerTransactions: builder.query({
      query: () => "/transactions/seller-transactions",
      providesTags: ["SellerTransaction"],
    }),
  }),
});

export const {
  useInitiatePaymentMutation,
  useVerifyAndCreateOrderMutation,
  useGetTransactionByIdQuery,
  useGetAllUserTransactionsQuery,
  useGetAllTransactionsQuery,
  useGetCheckoutIssuesQuery,
  useGetRefundIssuesQuery,
  useUpdateTransactionStatusMutation,
  useDeleteTransactionMutation,
  useGetUserTransactionsQuery,
  useGetSellerTransactionsQuery,
} = transactionApiSlice;
