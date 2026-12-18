import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bell, CheckCheck, LogOut } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import {
  getMyNotifications,
  isSafeInternalActionUrl,
  markAllNotificationsRead,
  markNotificationRead,
  NOTIFICATIONS_UPDATED_EVENT,
} from "../../services/api";
import NavIcon from "./NavIcon";

function formatShortTime(isoString) {
  if (!isoString) return "";
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "";
  const diffMin = Math.floor((Date.now() - d.getTime()) / 60000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function Topbar({
  activePage,
  brandName = "CareerMind",
  userInitial = "S",
  sidebarId = "student-sidebar",
  onMenuToggle,
  isMenuOpen = false,
}) {
  const auth = useAuth();
  const navigate = useNavigate();
  const [loggingOut, setLoggingOut] = useState(false);

  const userId = auth?.user?.id ?? null;
  const accessToken = auth?.session?.access_token ?? null;
  const isStudent =
    auth?.role === "student" && Boolean(userId) && Boolean(accessToken);
  const authScopeKey = isStudent ? `${userId}:${accessToken}` : "";

  const [bellOwnerKey, setBellOwnerKey] = useState(null);
  const [notifState, setNotifState] = useState({
    ownerKey: "",
    unreadCount: 0,
    previewItems: [],
    loading: false,
  });
  const [notifRefreshTick, setNotifRefreshTick] = useState(0);
  const popoverRef = useRef(null);
  const requestSeqRef = useRef(0);

  // Scoped derived state: immediately resets to 0 / [] / closed on logout or user/token change
  const hasMatchingState =
    Boolean(authScopeKey) && notifState.ownerKey === authScopeKey;
  const unreadCount = hasMatchingState ? notifState.unreadCount : 0;
  const previewItems = hasMatchingState ? notifState.previewItems : [];
  const loadingPreview =
    Boolean(authScopeKey) && (!hasMatchingState || notifState.loading);
  const bellOpen = Boolean(authScopeKey) && bellOwnerKey === authScopeKey;

  useEffect(() => {
    const requestSeq = requestSeqRef.current + 1;
    requestSeqRef.current = requestSeq;

    if (!isStudent || !authScopeKey) {
      return undefined;
    }

    const controller = new AbortController();
    let cancelled = false;
    const expectedScopeKey = authScopeKey;

    async function fetchUnreadSummary() {
      setNotifState((prev) =>
        prev.ownerKey === expectedScopeKey
          ? { ...prev, loading: true }
          : {
            ownerKey: expectedScopeKey,
            unreadCount: 0,
            previewItems: [],
            loading: true,
          }
      );

      try {
        const data = await getMyNotifications({
          accessToken,
          limit: 5,
          signal: controller.signal,
        });
        if (
          !cancelled &&
          !controller.signal.aborted &&
          requestSeqRef.current === requestSeq
        ) {
          setNotifState({
            ownerKey: expectedScopeKey,
            unreadCount: Number(data.unread_count || 0),
            previewItems: Array.isArray(data.notifications)
              ? data.notifications
              : [],
            loading: false,
          });
        }
      } catch {
        // Non-blocking: Topbar stays responsive if notifications table/backend is unavailable
        if (
          !cancelled &&
          !controller.signal.aborted &&
          requestSeqRef.current === requestSeq
        ) {
          setNotifState((prev) =>
            prev.ownerKey === expectedScopeKey
              ? { ...prev, loading: false }
              : {
                ownerKey: expectedScopeKey,
                unreadCount: 0,
                previewItems: [],
                loading: false,
              }
          );
        }
      }
    }

    fetchUnreadSummary();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [isStudent, authScopeKey, accessToken, notifRefreshTick]);

  useEffect(() => {
    if (!isStudent || !authScopeKey) return undefined;
    function handleRefreshEvent() {
      setNotifRefreshTick((n) => n + 1);
    }
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, handleRefreshEvent);
    return () => {
      window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, handleRefreshEvent);
    };
  }, [isStudent, authScopeKey]);

  useEffect(() => {
    if (!bellOpen) return undefined;
    function handleOutsideClick(event) {
      if (popoverRef.current && !popoverRef.current.contains(event.target)) {
        setBellOwnerKey(null);
      }
    }
    function handleKeyDown(event) {
      if (event.key === "Escape") {
        setBellOwnerKey(null);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [bellOpen]);

  const computedInitial =
    auth?.user?.email?.[0]?.toUpperCase() ||
    (auth?.role === "admin" ? "A" : userInitial);

  const roleLabel =
    auth?.role === "admin"
      ? "College Administrator"
      : auth?.role === "student"
        ? "Student"
        : null;

  async function handleLogout() {
    if (!auth?.signOut) {
      return;
    }

    // Invalidate any in-flight notification requests and immediately wipe notification state
    requestSeqRef.current += 1;
    setBellOwnerKey(null);
    setNotifState({
      ownerKey: "",
      unreadCount: 0,
      previewItems: [],
      loading: false,
    });

    setLoggingOut(true);
    try {
      await auth.signOut();
      navigate("/login", { replace: true });
    } finally {
      setLoggingOut(false);
    }
  }

  function handleToggleBell() {
    if (!authScopeKey) return;
    setBellOwnerKey((prev) => {
      const opening = prev !== authScopeKey;
      if (opening) {
        setNotifRefreshTick((n) => n + 1);
      }
      return opening ? authScopeKey : null;
    });
  }

  async function handlePreviewItemClick(item) {
    setBellOwnerKey(null);
    if (!item.is_read) {
      try {
        await markNotificationRead(item.id, { accessToken });
      } catch {
        // Non-blocking
      }
    }
    if (isSafeInternalActionUrl(item.action_url)) {
      navigate(item.action_url);
    } else {
      navigate("/notifications");
    }
  }

  async function handleQuickMarkAllRead() {
    if (unreadCount === 0) return;
    try {
      await markAllNotificationsRead({ accessToken });
    } catch {
      // Non-blocking
    }
  }

  return (
    <header className="topbar">
      <div className="topbar-left">
        {onMenuToggle && (
          <button
            type="button"
            className="topbar-menu-btn"
            onClick={onMenuToggle}
            aria-label={isMenuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={isMenuOpen}
            aria-controls={sidebarId}
          >
            <NavIcon name={isMenuOpen ? "close" : "menu"} size={18} />
          </button>
        )}
        <span className="topbar-breadcrumb">
          <span className="topbar-brand-prefix">{brandName}</span>
          <span className="topbar-brand-prefix topbar-breadcrumb-sep" aria-hidden="true">
            /
          </span>
          <strong>{activePage}</strong>
        </span>
      </div>

      <div className="topbar-actions">
        {isStudent && (
          <div className="topbar-notif-wrap" ref={popoverRef}>
            <button
              type="button"
              className="topbar-bell-btn"
              onClick={handleToggleBell}
              aria-label={
                unreadCount > 0
                  ? `Notifications (${unreadCount} unread)`
                  : "Notifications"
              }
              aria-expanded={bellOpen}
              aria-haspopup="dialog"
            >
              <Bell size={18} aria-hidden="true" />
              {unreadCount > 0 && (
                <span className="topbar-bell-badge" aria-hidden="true">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </button>

            {bellOpen && (
              <div
                className="topbar-notif-popover"
                role="dialog"
                aria-label="Recent notifications"
              >
                <div className="topbar-notif-head">
                  <div>
                    <strong>Notifications</strong>
                    {unreadCount > 0 && (
                      <span className="topbar-notif-sub">
                        {unreadCount} unread
                      </span>
                    )}
                  </div>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      className="topbar-notif-markall"
                      onClick={handleQuickMarkAllRead}
                    >
                      <CheckCheck size={13} aria-hidden="true" />
                      Mark all read
                    </button>
                  )}
                </div>

                {loadingPreview && previewItems.length === 0 ? (
                  <p className="topbar-notif-empty">Loading notifications...</p>
                ) : previewItems.length === 0 ? (
                  <p className="topbar-notif-empty">
                    No notifications yet. Milestone unlocks and deadline
                    reminders will appear here.
                  </p>
                ) : (
                  <ul className="topbar-notif-list">
                    {previewItems.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          className={`topbar-notif-item ${item.is_read ? "" : "is-unread"
                            }`}
                          onClick={() => handlePreviewItemClick(item)}
                        >
                          <div className="topbar-notif-item-top">
                            <span className="topbar-notif-item-title">
                              {!item.is_read && (
                                <span
                                  className="topbar-notif-dot"
                                  aria-hidden="true"
                                />
                              )}
                              {item.title}
                            </span>
                            <span className="topbar-notif-item-time">
                              {formatShortTime(item.created_at)}
                            </span>
                          </div>
                          <p>{item.message}</p>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="topbar-notif-footer">
                  <Link
                    to="/notifications"
                    onClick={() => setBellOwnerKey(null)}
                  >
                    View all notifications
                  </Link>
                </div>
              </div>
            )}
          </div>
        )}

        {roleLabel && <span className="topbar-role-badge">{roleLabel}</span>}
        <div
          className="avatar"
          title={auth?.user?.email || "CareerMind User"}
        >
          {computedInitial}
        </div>
        {auth?.user && (
          <button
            type="button"
            className="logout-btn"
            onClick={handleLogout}
            disabled={loggingOut}
            aria-label={loggingOut ? "Signing out" : "Logout"}
          >
            <LogOut size={14} aria-hidden="true" />
            <span>{loggingOut ? "Signing out..." : "Logout"}</span>
          </button>
        )}
      </div>
    </header>
  );
}

export default Topbar;
