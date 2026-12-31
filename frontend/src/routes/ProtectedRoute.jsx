import { useSelector } from 'react-redux'
import { Navigate, Outlet, useLocation } from 'react-router-dom'

// The session is an httpOnly cookie the page cannot read. The kept profile says
// who is signed in; the server refuses requests once the cookie has expired,
// and that signs the browser out (services/apiSlice.js).
export default function ProtectedRoute({ allowedRoles, children }) {
  const user = useSelector(state => state.auth.user)
  const location = useLocation()

  if (!user) {
    return <Navigate to="/auth/login" state={{ from: location }} replace />
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/" replace />
  }

  return <>{children || <Outlet />}</>
}
