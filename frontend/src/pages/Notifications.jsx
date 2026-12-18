import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowUpRight,
  Bell,
  Briefcase,
  Building2,
  CalendarClock,
  Check,
  CheckCheck,
  CheckCircle2,
  FileText,
  Mic,
  RefreshCw,
  Trash2,
  Trophy,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  deleteNotification,
  getMyNotifications,
  isSafeInternalActionUrl,
  markAllNotificationsRead,
  markNotificationRead,
} from "../services/api";
import "../styles/notifications.css";

const TYPE_CONFIG = {
  achievement: { label: "Achievement", icon: Trophy, tone: "is-lavender" },
  deadline: { label: "Deadline", icon: CalendarClock, tone: "is-amber" },
  interview: { label: "Interview", icon: Mic, tone: "is-blue" },
  application: { label: "Application", icon: Briefcase, tone: "is-blue" },
  resume: { label: "Resume", icon: FileText, tone: "is-emerald" },
  system: { label: "Update", icon: Bell, tone: "is-neutral" },
};

function isPlacementAnnouncement(item) {
  return Boolean(
    item?.dedupe_key &&
      String(item.dedupe_key).startsWith("placement_drive_published:")
  );
}

function isPlacementStatusUpdate(item) {
  return Boolean(
    item?.dedupe_key &&
      String(item.dedupe_key).startsWith("placement_app_status:")
  );
}

function isTrainingEventAnnouncement(item) {
  return Boolean(
    item?.dedupe_key &&
      String(item.dedupe_key).startsWith("training_event_published:")
  );
}

function isTrainingRegistrationUpdate(item) {
  return Boolean(
    item?.dedupe_key &&
      String(item.dedupe_key).startsWith("training_reg_status:")
  );
}

function getNotificationPresentation(item) {
  if (isPlacementAnnouncement(item)) {
    return {
      label: "Placement Drive",
      icon: Building2,
      tone: "is-lavender",
      actionLabel: "View Opportunity",
      showEligiblePill: true,
    };
  }
  if (isPlacementStatusUpdate(item)) {
    return {
      label: "Application Status",
      icon: Briefcase,
      tone: "is-blue",
      actionLabel: "View Application",
      showEligiblePill: false,
    };
  }
  if (isTrainingEventAnnouncement(item)) {
    return {
      label: "Training & Event",
      icon: CalendarClock,
      tone: "is-lavender",
      actionLabel: "View Event",
      showEligiblePill: true,
    };
  }
  if (isTrainingRegistrationUpdate(item)) {
    return {
      label: "Event Registration",
      icon: CalendarClock,
      tone: "is-blue",
      actionLabel: "View Registration",
      showEligiblePill: false,
    };
  }
  const base = TYPE_CONFIG[item?.notification_type] || TYPE_CONFIG.system;
  return {
    ...base,
    actionLabel: "Open related page",
    showEligiblePill: false,
  };
}

function formatTimestamp(isoString) {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function Notifications() {
  const auth = useAuth();
  const navigate = useNavigate();
  const accessToken = auth?.session?.access_token ?? null;

  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [filterMode, setFilterMode] = useState("all"); // "all" | "unread"

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    async function loadNotifications() {
      setLoading(true);
      setError("");
      try {
        const data = await getMyNotifications({
          accessToken,
          unreadOnly: filterMode === "unread",
          notificationType:
            filterMode === "placements" ? "application" : undefined,
          signal: controller.signal,
        });
        if (!cancelled) {
          setNotifications(data.notifications || []);
          setUnreadCount(Number(data.unread_count || 0));
          setTotalCount(Number(data.total_count || 0));
        }
      } catch (err) {
        if (!cancelled && err.name !== "AbortError") {
          setError(err.message || "Unable to load notifications.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadNotifications();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [accessToken, filterMode, reloadNonce]);

  async function handleMarkRead(notificationId) {
    setBusyId(notificationId);
    setError("");
    setStatusMessage("");
    try {
      const updated = await markNotificationRead(notificationId, { accessToken });
      setNotifications((prev) => {
        if (filterMode === "unread") {
          return prev.filter((item) => item.id !== notificationId);
        }
        return prev.map((item) => (item.id === notificationId ? updated : item));
      });
      setUnreadCount((prev) => Math.max(0, prev - 1));
      setStatusMessage("Notification marked as read.");
    } catch (err) {
      setError(err.message || "Unable to mark notification as read.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkAllRead() {
    if (unreadCount === 0) return;
    setMarkingAll(true);
    setError("");
    setStatusMessage("");
    try {
      const res = await markAllNotificationsRead({ accessToken });
      if (filterMode === "unread") {
        setNotifications([]);
      } else {
        setNotifications((prev) =>
          prev.map((item) => ({ ...item, is_read: true }))
        );
      }
      setUnreadCount(Number(res.unread_count || 0));
      setStatusMessage(
        res.updated_count > 0
          ? `Marked ${res.updated_count} notification${
              res.updated_count === 1 ? "" : "s"
            } as read.`
          : "All notifications are already read."
      );
    } catch (err) {
      setError(err.message || "Unable to mark all notifications as read.");
    } finally {
      setMarkingAll(false);
    }
  }

  async function handleDelete(notification) {
    setBusyId(notification.id);
    setError("");
    setStatusMessage("");
    try {
      await deleteNotification(notification.id, { accessToken });
      setNotifications((prev) =>
        prev.filter((item) => item.id !== notification.id)
      );
      setTotalCount((prev) => Math.max(0, prev - 1));
      if (!notification.is_read) {
        setUnreadCount((prev) => Math.max(0, prev - 1));
      }
      setStatusMessage("Notification removed.");
    } catch (err) {
      setError(err.message || "Unable to delete notification.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleNotificationClick(notification) {
    const canNavigate = isSafeInternalActionUrl(notification.action_url);
    if (!notification.is_read) {
      try {
        await markNotificationRead(notification.id, { accessToken });
        setUnreadCount((prev) => Math.max(0, prev - 1));
        setNotifications((prev) =>
          filterMode === "unread"
            ? prev.filter((item) => item.id !== notification.id)
            : prev.map((item) =>
                item.id === notification.id ? { ...item, is_read: true } : item
              )
        );
      } catch {
        // Non-blocking: still allow navigation if action_url is valid
      }
    }
    if (canNavigate) {
      navigate(notification.action_url);
    }
  }

  return (
    <div className="notif-page">
      <header className="notif-header">
        <div>
          <p className="eyebrow">MY ACTIVITY</p>
          <div className="notif-title-row">
            <h1>Notifications</h1>
            <span
              className={`notif-unread-badge ${
                unreadCount > 0 ? "has-unread" : ""
              }`}
            >
              {loading ? "…" : `${unreadCount} unread`}
            </span>
          </div>
          <p className="notif-subtitle">
            Discover new campus placement drives you&apos;re eligible for, track
            application status updates, and stay on top of milestones and
            deadlines.
          </p>
        </div>

        <div className="notif-header-actions">
          <button
            type="button"
            className="notif-btn notif-btn-secondary"
            onClick={() => setReloadNonce((n) => n + 1)}
            disabled={loading}
          >
            <RefreshCw size={15} className={loading ? "notif-spin" : ""} />
            Refresh
          </button>
          <button
            type="button"
            className="notif-btn notif-btn-primary"
            onClick={handleMarkAllRead}
            disabled={loading || markingAll || unreadCount === 0}
          >
            <CheckCheck size={15} />
            {markingAll ? "Updating..." : "Mark all as read"}
          </button>
        </div>
      </header>

      {error && (
        <div className="notif-alert is-error" role="alert">
          <div className="notif-alert-body">
            <AlertCircle size={17} aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            className="notif-btn notif-btn-secondary notif-btn-sm"
            onClick={() => setReloadNonce((n) => n + 1)}
          >
            Retry
          </button>
        </div>
      )}

      {statusMessage && (
        <div className="notif-alert is-success" role="status">
          <div className="notif-alert-body">
            <CheckCircle2 size={17} aria-hidden="true" />
            <span>{statusMessage}</span>
          </div>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="notif-toolbar">
        <div className="notif-tabs" role="tablist" aria-label="Notification filter">
          <button
            type="button"
            role="tab"
            aria-selected={filterMode === "all"}
            className={`notif-tab ${filterMode === "all" ? "is-active" : ""}`}
            onClick={() => setFilterMode("all")}
          >
            All ({loading ? "…" : totalCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filterMode === "unread"}
            className={`notif-tab ${filterMode === "unread" ? "is-active" : ""}`}
            onClick={() => setFilterMode("unread")}
          >
            Unread ({loading ? "…" : unreadCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={filterMode === "placements"}
            className={`notif-tab ${filterMode === "placements" ? "is-active" : ""}`}
            onClick={() => setFilterMode("placements")}
          >
            Placement Drives
          </button>
        </div>
      </div>

      {/* List / Skeleton / Empty */}
      {(() => {
        const visibleNotifications =
          filterMode === "placements"
            ? notifications.filter(isPlacementAnnouncement)
            : notifications;

        if (loading) {
          return (
            <div className="notif-list" aria-label="Loading notifications">
              {[1, 2, 3, 4].map((idx) => (
                <div key={idx} className="notif-skeleton" />
              ))}
            </div>
          );
        }

        if (visibleNotifications.length === 0) {
          return (
            <section className="notif-empty-card">
              <div className="notif-empty-icon" aria-hidden="true">
                <Bell size={22} />
              </div>
              <h3>
                {filterMode === "unread"
                  ? "You're all caught up"
                  : filterMode === "placements"
                    ? "No placement announcements yet"
                    : "No notifications yet"}
              </h3>
              <p>
                {filterMode === "unread"
                  ? "Every notification has been read. Switch to All to review past updates."
                  : filterMode === "placements"
                    ? "When your college placement cell publishes a new drive you are eligible for, it will appear here."
                    : "Placement drive announcements, milestone unlocks, and upcoming deadlines will appear here automatically."}
              </p>
            </section>
          );
        }

        return (
          <section className="notif-list" aria-label="Notification items">
            {visibleNotifications.map((item) => {
              const cfg = getNotificationPresentation(item);
              const TypeIcon = cfg.icon;
              const hasAction = isSafeInternalActionUrl(item.action_url);
              const isBusy = busyId === item.id;

              return (
                <article
                  key={item.id}
                  className={`notif-card ${item.is_read ? "is-read" : "is-unread"}`}
                >
                  <button
                    type="button"
                    className={`notif-card-main ${hasAction ? "is-clickable" : ""}`}
                    onClick={() => handleNotificationClick(item)}
                    disabled={!hasAction && item.is_read}
                  >
                    <div
                      className={`notif-icon-wrap ${cfg.tone}`}
                      aria-hidden="true"
                    >
                      <TypeIcon size={18} />
                    </div>

                    <div className="notif-content">
                      <div className="notif-meta-row">
                        <span className={`notif-type-pill ${cfg.tone}`}>
                          {cfg.label}
                        </span>
                        {cfg.showEligiblePill && (
                          <span className="notif-type-pill is-emerald">
                            Eligible
                          </span>
                        )}
                        {!item.is_read && (
                          <span className="notif-unread-dot" title="Unread">
                            Unread
                          </span>
                        )}
                        <span className="notif-time">
                          {formatTimestamp(item.created_at)}
                        </span>
                      </div>

                      <h3>{item.title}</h3>
                      <p>{item.message}</p>

                      {hasAction && (
                        <span className="notif-link-hint">
                          {cfg.actionLabel}
                          <ArrowUpRight size={13} aria-hidden="true" />
                        </span>
                      )}
                    </div>
                  </button>

                  <div className="notif-card-actions">
                    {!item.is_read && (
                      <button
                        type="button"
                        className="notif-icon-btn"
                        title="Mark as read"
                        aria-label={`Mark "${item.title}" as read`}
                        disabled={isBusy}
                        onClick={() => handleMarkRead(item.id)}
                      >
                        <Check size={15} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="notif-icon-btn is-danger"
                      title="Delete notification"
                      aria-label={`Delete "${item.title}"`}
                      disabled={isBusy}
                      onClick={() => handleDelete(item)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </article>
              );
            })}
          </section>
        );
      })()}
    </div>
  );
}

export default Notifications;
