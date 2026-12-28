import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";

const baseQuery = fetchBaseQuery({
  baseUrl: "/api",
  credentials: "include",
  prepareHeaders: (headers, { getState }) => {
    const token = getState().auth.token;
    if (token) {
      headers.set("authorization", `Bearer ${token}`);
    }
    return headers;
  },
});

export const apiSlice = createApi({
  reducerPath: "api",
  baseQuery,
  tagTypes: ["Product", "User", "Order", "Category", "Cart", "Addresses", "Review", "Return", "MyOrder", "AdminOrder", "SellerOrder", "Wishlist", "Conversation", "Message"],
  // Each feature adds its own endpoints with apiSlice.injectEndpoints().
  endpoints: () => ({}),
});
