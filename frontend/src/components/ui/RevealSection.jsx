import { useEffect, useRef, useState } from "react";

/**
 * One-shot IntersectionObserver scroll-reveal wrapper.
 * Immediately visible when prefers-reduced-motion: reduce is active.
 */
export default function RevealSection({
  as = "div",
  delayMs = 0,
  threshold = 0.1,
  className = "",
  style,
  children,
  ...rest
}) {
  const reducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const [visible, setVisible] = useState(
    () => reducedMotion || typeof IntersectionObserver !== "function"
  );
  const ref = useRef(null);

  useEffect(() => {
    if (visible || !ref.current) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold }
    );

    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [visible, threshold]);

  const Tag = as;
  return (
    <Tag
      ref={ref}
      className={`cm-reveal ${visible ? "is-visible" : ""} ${className}`.trim()}
      style={{ "--cm-reveal-delay": `${delayMs}ms`, ...style }}
      {...rest}
    >
      {children}
    </Tag>
  );
}
