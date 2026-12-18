import AnimatedCounter from "./AnimatedCounter";

/**
 * Accessible native SVG circular progress ring with smooth stroke-dashoffset animation.
 */
export default function ProgressRing({
  value = 0,
  valueText = null,
  size = 96,
  strokeWidth = 7,
  tone = "amber",
  label = "",
  ariaLabel = "Progress",
  loading = false,
}) {
  const clamped = loading ? 0 : Math.max(0, Math.min(100, Number(value) || 0));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div
      className="cm-ring-wrap"
      style={{ width: size, height: size }}
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <svg
        className="cm-ring-svg"
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        aria-hidden="true"
      >
        <circle
          className="cm-ring-track"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={strokeWidth}
        />
        <circle
          className={`cm-ring-indicator is-${tone}`}
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="cm-ring-center">
        <span className="cm-ring-value">
          {loading ? (
            "—"
          ) : valueText !== null ? (
            valueText
          ) : (
            <AnimatedCounter value={Math.round(clamped)} suffix="%" />
          )}
        </span>
        {label && <span className="cm-ring-label">{label}</span>}
      </div>
    </div>
  );
}
