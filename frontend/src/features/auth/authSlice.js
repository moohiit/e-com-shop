import { createAsyncThunk, createSlice } from '@reduxjs/toolkit'
import { apiSlice } from '../../services/apiSlice'
import toast from 'react-hot-toast'
import { storedUser, storeUser, takeLegacyUser } from './session'

// The profile kept from the last sign-in; the server confirms it on load
// (SessionCheck in App.jsx). The session itself is an httpOnly cookie.
const initialState = {
  user: takeLegacyUser() || storedUser(),
}

const withId = (user) => (user ? { ...user, id: user._id } : null)

export const logoutUser = createAsyncThunk(
  "auth/logoutUser",
  async (_, { dispatch }) => {
    try {
      const response = await dispatch(apiSlice.endpoints.logout.initiate()).unwrap();
      if (response.success) {
        toast.success(response.message || "Logout Successful")
      }
    } catch (error) {
      // Signed out here either way; the cookie expires on its own.
      console.error("Logout error:", error);
    } finally {
      dispatch(apiSlice.util.resetApiState());
      storeUser(null);
    }
  }
);

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    loginSuccess: (state, action) => {
      const user = withId(action.payload.user);
      storeUser(user);
      state.user = user;
    },
    // The server confirmed the session; keep its fresh copy of the profile.
    sessionConfirmed: (state, action) => {
      const user = withId(action.payload);
      storeUser(user);
      state.user = user;
    },
    // The server answered 401: the cookie expired or the account was closed.
    sessionEnded: (state) => {
      storeUser(null);
      state.user = null;
    },
    // After a profile edit: merge, so fields the answer leaves out are kept.
    updateProfile(state, action) {
      const user = withId({ ...state.user, ...action.payload });
      storeUser(user);
      state.user = user;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(logoutUser.fulfilled, (state) => {
      state.user = null;
    });
  },
});

export const { loginSuccess, sessionConfirmed, sessionEnded, updateProfile } = authSlice.actions
export default authSlice.reducer
