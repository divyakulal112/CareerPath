import { useCallback, useRef } from "react";
import { Link } from "react-router-dom";

/**
 * Glass card container with subtle pointer-tracked spotlight illumination.
 * Updates CSS variables directly on the DOM node to avoid React re-renders.
 */
export default function SpotlightCard({
  as = "article",
  to = null,
  interactive = false,
  className = "",
  style,
  children,
  ...rest
}) {
  const nodeRef = useRef(null);

  const handleMouseMove = useCallback((event) => {
    const el = nodeRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${event.clientX - rect.left}px`);
    el.style.setProperty("--my", `${event.clientY - rect.top}px`);
  }, []);

  const combinedClass = `cm-spotlight-card ${
    interactive || to ? "is-interactive" : ""
  } ${className}`.trim();

  if (to) {
    return (
      <Link
        ref={nodeRef}
        to={to}
        className={combinedClass}
        style={style}
        onMouseMove={handleMouseMove}
        {...rest}
      >
        {children}
      </Link>
    );
  }

  const Tag = as;
  return (
    <Tag
      ref={nodeRef}
      className={combinedClass}
      style={style}
      onMouseMove={handleMouseMove}
      {...rest}
    >
      {children}
    </Tag>
  );
}
