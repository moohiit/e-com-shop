import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { FlaskConical } from "lucide-react";
import { logoutUser } from "../../features/auth/authSlice";
import { clearPurchaseMode } from "../../hooks/usePurchaseMode";

const ROLE_LABEL = { user: "shopper", seller: "seller", admin: "admin" };

/** A slim strip shown on every page while signed in as a demo account. */
const DemoBanner = ({ className = "" }) => {
  const user = useSelector((state) => state.auth.user);
  const dispatch = useDispatch();
  const navigate = useNavigate();

  if (!user?.isDemo) return null;

  const createOwnAccount = async () => {
    clearPurchaseMode();
    await dispatch(logoutUser());
    navigate("/auth/register");
  };

  return (
    <div
      role="status"
      className={`flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-2 text-xs sm:text-sm bg-amber-100 dark:bg-amber-900/40 text-amber-900 dark:text-amber-100 border-b border-amber-200 dark:border-amber-800 ${className}`}
    >
      <span className="inline-flex items-center gap-1.5 font-semibold">
        <FlaskConical size={14} aria-hidden="true" />
        Demo account
      </span>
      <span className="text-amber-800 dark:text-amber-200">
        You are the sample {ROLE_LABEL[user.role] || "user"}. Changes are wiped for the next visitor.
      </span>
      <button
        type="button"
        onClick={createOwnAccount}
        className="font-semibold underline underline-offset-2 hover:no-underline"
      >
        Create your own account
      </button>
    </div>
  );
};

export default DemoBanner;
