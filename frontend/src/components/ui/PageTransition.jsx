import { useLocation } from "react-router-dom";

/**
 * Wraps route content to provide a subtle, fast entrance transition on route changes.
 * Automatically disabled under prefers-reduced-motion via motion.css.
 */
export default function PageTransition({ children, transitionKey, className = "" }) {
  const { pathname } = useLocation();
  const activeKey = transitionKey ?? pathname;

  return (
    <div key={activeKey} className={`cm-page-transition ${className}`.trim()}>
      {children}
    </div>
  );
}
