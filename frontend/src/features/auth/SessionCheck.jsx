import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useSessionQuery } from "./authApi";
import { sessionConfirmed } from "./authSlice";

/**
 * Asks the server, once per page load, whether the kept profile still has a
 * session. A 401 signs the browser out (services/apiSlice.js); an answer
 * refreshes the profile (a changed role, name or picture).
 */
export default function SessionCheck() {
  const dispatch = useDispatch();
  const signedIn = useSelector((state) => Boolean(state.auth.user));
  const { data } = useSessionQuery(undefined, { skip: !signedIn });

  useEffect(() => {
    if (data?.user) dispatch(sessionConfirmed(data.user));
  }, [data, dispatch]);

  return null;
}
