import { apiSlice } from "../../services/apiSlice.js";

const authApiSlice = apiSlice.injectEndpoints({
  endpoints: (builder) => ({
    login: builder.mutation({
      query: (credentials) => ({
        url: "/auth/login",
        method: "POST",
        body: credentials,
      }),
      invalidatesTags: ["User"],
    }),
    // One-click entry to a shared sample account: role is "buyer", "seller" or "admin".
    demoLogin: builder.mutation({
      query: (role) => ({
        url: "/auth/demo",
        method: "POST",
        body: { role },
      }),
      invalidatesTags: ["User"],
    }),
    register: builder.mutation({
      query: (credentials) => ({
        url: "/auth/register",
        method: "POST",
        body: credentials,
      }),
    }),
    resendVerification: builder.mutation({
      query: ({ email }) => ({
        url: "/auth/resend-verification",
        method: "POST",
        body: { email },
      }),
    }),
    verifyEmail: builder.mutation({
      query: (token) => ({
        url: `/auth/verify-email/${token}`,
        method: "GET",
      }),
    }),
    logout: builder.mutation({
      query: () => ({
        url: "/auth/logout",
        method: "POST",
      }),
      invalidatesTags: ["User", "Cart"],
    }),
    // Who the sign-in cookie belongs to (checked when the site loads)
    session: builder.query({
      query: () => "/auth/session",
      keepUnusedDataFor: 0,
    }),
    sendOtp: builder.mutation({
      query: (data) => ({
        url: "/auth/forgot-password",
        method: "POST",
        body: data,
      }),
    }),

    verifyOtp: builder.mutation({
      query: (data) => ({
        url: "/auth/verify-otp",
        method: "POST",
        body: data,
      }),
    }),

    resetPassword: builder.mutation({
      query: (data) => ({
        url: "/auth/reset-password",
        method: "POST",
        body: data,
      }),
    }),
    updateProfile: builder.mutation({
      query: (userData) => ({
        url: "/user/profile",
        method: "PUT",
        body: userData,
      }),
      invalidatesTags: ["User"],
    }),
    updateProfliePassword: builder.mutation({
      query: ({ currentPassword, newPassword }) => ({
        url: "/user/profile/update-password",
        method: "PUT",
        body: { currentPassword, newPassword },
      }),
      invalidatesTags: ["User"],
    }),
    sendContactMessage: builder.mutation({
      query: (data) => ({
        url: "/auth/contact",
        method: "POST",
        body: data,
      }),
    }),
  }),
});

export const {
  useLoginMutation,
  useDemoLoginMutation,
  useRegisterMutation,
  useVerifyEmailMutation,
  useResendVerificationMutation,
  useLogoutMutation,
  useSessionQuery,
  useSendOtpMutation,
  useVerifyOtpMutation,
  useResetPasswordMutation,
  useUpdateProfileMutation,
  useUpdateProfliePasswordMutation,
  useSendContactMessageMutation,
} = authApiSlice;
