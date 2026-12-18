import { useEffect, useRef, useState } from "react";

/**
 * Smooth ease-out counter for real numeric statistics.
 * Honors prefers-reduced-motion and renders non-numeric placeholders directly.
 */
export default function AnimatedCounter({
  value,
  duration = 620,
  prefix = "",
  suffix = "",
  decimals = 0,
}) {
  const numericTarget = typeof value === "number" && Number.isFinite(value) ? value : null;
  const reducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const [displayValue, setDisplayValue] = useState(() =>
    numericTarget === null ? 0 : reducedMotion ? numericTarget : 0
  );
  const prevTargetRef = useRef(reducedMotion && numericTarget !== null ? numericTarget : 0);

  useEffect(() => {
    if (numericTarget === null || reducedMotion) {
      return undefined;
    }

    const startVal = prevTargetRef.current;
    const delta = numericTarget - startVal;
    if (delta === 0) {
      return undefined;
    }

    let frameId = 0;
    const startedAt = performance.now();

    function tick(now) {
      const elapsed = now - startedAt;
      const progress = Math.min(1, elapsed / duration);
      // Ease-out cubic
      const eased = 1 - Math.pow(1 - progress, 3);
      const nextVal = startVal + delta * eased;
      setDisplayValue(nextVal);

      if (progress < 1) {
        frameId = window.requestAnimationFrame(tick);
      } else {
        prevTargetRef.current = numericTarget;
      }
    }

    frameId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frameId);
  }, [numericTarget, duration, reducedMotion]);

  if (numericTarget === null) {
    return <>{value ?? "—"}</>;
  }

  const shown = reducedMotion ? numericTarget : displayValue;
  const formatted =
    decimals > 0 ? shown.toFixed(decimals) : String(Math.round(shown));

  return (
    <>
      {prefix}
      {formatted}
      {suffix}
    </>
  );
}
