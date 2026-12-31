import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";

// The session is the httpOnly "jwt" cookie, sent with every request; the
// browser never holds the token itself (see features/auth/session.js).
const rawBaseQuery = fetchBaseQuery({
  baseUrl: "/api",
  credentials: "include",
});

// Sign-in forms answer 401 for a wrong password; that is not a lost session.
const SIGN_IN_PATHS = ["/auth/login", "/auth/register", "/auth/demo", "/auth/logout"];

const baseQuery = async (args, api, extraOptions) => {
  const result = await rawBaseQuery(args, api, extraOptions);
  const url = typeof args === "string" ? args : args?.url || "";
  if (
    result.error?.status === 401 &&
    api.getState().auth?.user &&
    !SIGN_IN_PATHS.some((path) => url.startsWith(path))
  ) {
    // The cookie expired or the account was closed: sign out here too.
    // (A plain action, so this file does not import the auth slice.)
    api.dispatch({ type: "auth/sessionEnded" });
  }
  return result;
};

export const apiSlice = createApi({
  reducerPath: "api",
  baseQuery,
  tagTypes: ["Product", "User", "Order", "Category", "Cart", "Addresses", "Review", "Return", "MyOrder", "AdminOrder", "SellerOrder", "Wishlist", "Conversation", "Message", "Transaction", "SellerTransaction", "Dashboard"],
  // Each feature adds its own endpoints with apiSlice.injectEndpoints().
  endpoints: () => ({}),
});
