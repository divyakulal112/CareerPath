import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Briefcase,
  CalendarDays,
  CornerDownLeft,
  LayoutDashboard,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Users,
  X,
} from "lucide-react";
import { ADMIN_NAV_ITEMS } from "../../config/adminNavigation";
import { STUDENT_NAV_SECTIONS } from "../../config/studentNavigation";
import NavIcon from "./NavIcon";

const ADMIN_ICON_MAP = {
  dashboard: LayoutDashboard,
  students: Users,
  placements: Briefcase,
  training: CalendarDays,
};

function CommandPalette({
  isOpen,
  onClose,
  role,
  isSidebarCollapsed = false,
  onToggleSidebarCollapse,
  onSignOut,
}) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const commands = useMemo(() => {
    const navCommands =
      role === "admin"
        ? ADMIN_NAV_ITEMS.map((item) => ({
            id: `nav:${item.path}`,
            label: item.label,
            description: item.description || "Administration module",
            group: "Administration",
            path: item.path,
            iconType: "admin",
            iconName: item.icon,
            isCurrent: item.end
              ? pathname === item.path
              : pathname === item.path || pathname.startsWith(`${item.path}/`),
            keywords: `${item.label} ${item.path} admin`.toLowerCase(),
          }))
        : STUDENT_NAV_SECTIONS.flatMap((section) =>
            section.items.map((item) => ({
              id: `nav:${item.path}`,
              label: item.label,
              description: section.title,
              group: section.title,
              path: item.path,
              iconType: "student",
              iconName: item.icon,
              isCurrent:
                pathname === item.path || pathname.startsWith(`${item.path}/`),
              keywords: `${item.label} ${section.title} ${item.path}`.toLowerCase(),
            }))
          );

    const actionCommands = [];
    if (onToggleSidebarCollapse) {
      actionCommands.push({
        id: "action:toggle-sidebar",
        label: isSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar",
        description: "Toggle navigation rail width",
        group: "Workspace Actions",
        iconType: "action",
        iconName: isSidebarCollapsed ? "expand" : "collapse",
        keywords: "sidebar collapse expand toggle navigation layout",
        onSelect: () => onToggleSidebarCollapse(),
      });
    }
    if (onSignOut) {
      actionCommands.push({
        id: "action:sign-out",
        label: "Sign out",
        description: "End your current CareerMind session",
        group: "Workspace Actions",
        iconType: "action",
        iconName: "logout",
        isDanger: true,
        keywords: "logout sign out exit account",
        onSelect: () => onSignOut(),
      });
    }

    return [...navCommands, ...actionCommands];
  }, [role, pathname, isSidebarCollapsed, onToggleSidebarCollapse, onSignOut]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(q) ||
        cmd.group.toLowerCase().includes(q) ||
        cmd.keywords.includes(q)
    );
  }, [commands, query]);

  const grouped = useMemo(() => {
    const map = new Map();
    filtered.forEach((cmd, flatIndex) => {
      if (!map.has(cmd.group)) {
        map.set(cmd.group, []);
      }
      map.get(cmd.group).push({ ...cmd, flatIndex });
    });
    return Array.from(map.entries());
  }, [filtered]);

  const safeActiveIndex =
    filtered.length === 0 ? -1 : Math.min(activeIndex, filtered.length - 1);

  useEffect(() => {
    if (!isOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const rafId = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || safeActiveIndex < 0 || !listRef.current) return;
    const activeEl = listRef.current.querySelector(
      `[data-cmd-index="${safeActiveIndex}"]`
    );
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [isOpen, safeActiveIndex]);

  function handleClose() {
    setQuery("");
    setActiveIndex(0);
    onClose();
  }

  function executeCommand(cmd) {
    if (!cmd) return;
    handleClose();
    if (cmd.onSelect) {
      cmd.onSelect();
    } else if (cmd.path) {
      navigate(cmd.path);
    }
  }

  function handleKeyDown(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      handleClose();
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((prev) => (prev + 1) % filtered.length);
      }
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (filtered.length > 0) {
        setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
      }
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (safeActiveIndex >= 0 && filtered[safeActiveIndex]) {
        executeCommand(filtered[safeActiveIndex]);
      }
    }
  }

  if (!isOpen) return null;

  function renderIcon(cmd) {
    if (cmd.iconType === "student") {
      return <NavIcon name={cmd.iconName} size={15} className="cm-cmd-icon" />;
    }
    if (cmd.iconType === "admin") {
      const Icon = ADMIN_ICON_MAP[cmd.iconName] || LayoutDashboard;
      return <Icon size={15} className="cm-cmd-icon" aria-hidden="true" />;
    }
    if (cmd.iconName === "expand") {
      return <PanelLeftOpen size={15} className="cm-cmd-icon" aria-hidden="true" />;
    }
    if (cmd.iconName === "collapse") {
      return <PanelLeftClose size={15} className="cm-cmd-icon" aria-hidden="true" />;
    }
    return <LogOut size={15} className="cm-cmd-icon" aria-hidden="true" />;
  }

  return (
    <div
      className="cm-cmd-backdrop cm-modal-backdrop-anim"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          handleClose();
        }
      }}
    >
      <div
        className="cm-cmd-dialog cm-modal-panel-anim"
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        onKeyDown={handleKeyDown}
      >
        <div className="cm-cmd-header">
          <Search size={16} className="cm-cmd-search-icon" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            className="cm-cmd-input"
            placeholder="Jump to a module or run an action..."
            aria-label="Search modules and actions"
            aria-autocomplete="list"
            aria-controls="cm-cmd-listbox"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
          />
          {query && (
            <button
              type="button"
              className="cm-cmd-clear"
              onClick={() => {
                setQuery("");
                setActiveIndex(0);
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
            >
              <X size={14} aria-hidden="true" />
            </button>
          )}
          <kbd className="cm-cmd-esc">ESC</kbd>
        </div>

        <div
          id="cm-cmd-listbox"
          ref={listRef}
          className="cm-cmd-body"
          role="listbox"
          aria-label="Available commands"
        >
          {grouped.length === 0 ? (
            <div className="cm-cmd-empty">
              <p>No matching modules or actions for &ldquo;{query}&rdquo;.</p>
            </div>
          ) : (
            grouped.map(([groupName, groupItems]) => (
              <div className="cm-cmd-group" key={groupName}>
                <div className="cm-cmd-group-label">{groupName}</div>
                {groupItems.map((cmd) => {
                  const isActive = cmd.flatIndex === safeActiveIndex;
                  return (
                    <button
                      key={cmd.id}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      data-cmd-index={cmd.flatIndex}
                      className={`cm-cmd-item ${isActive ? "is-active" : ""} ${
                        cmd.isDanger ? "is-danger" : ""
                      }`.trim()}
                      onMouseEnter={() => setActiveIndex(cmd.flatIndex)}
                      onClick={() => executeCommand(cmd)}
                    >
                      <span className="cm-cmd-item-left">
                        {renderIcon(cmd)}
                        <span className="cm-cmd-item-text">
                          <strong>{cmd.label}</strong>
                          {cmd.description && <small>{cmd.description}</small>}
                        </span>
                      </span>
                      <span className="cm-cmd-item-right">
                        {cmd.isCurrent && (
                          <span className="cm-cmd-current-pill">Current</span>
                        )}
                        {isActive ? (
                          <CornerDownLeft size={13} aria-hidden="true" />
                        ) : (
                          <ArrowRight size={13} className="cm-cmd-arrow" aria-hidden="true" />
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="cm-cmd-footer" aria-hidden="true">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> Navigate
          </span>
          <span>
            <kbd>↵</kbd> Open
          </span>
          <span>
            <kbd>Esc</kbd> Close
          </span>
        </div>
      </div>
    </div>
  );
}

export default CommandPalette;
