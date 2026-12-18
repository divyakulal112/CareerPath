import { useState } from "react";

/**
 * Zero-dependency interactive bar/funnel chart for real backend statistics.
 * Supports horizontal and vertical layouts with keyboard-accessible tooltips.
 */
export default function InteractiveBarChart({
  items = [],
  orientation = "horizontal",
  ariaLabel = "Statistics chart",
  emptyMessage = "No data available yet.",
}) {
  const [activeIndex, setActiveIndex] = useState(null);

  const safeItems = Array.isArray(items) ? items : [];
  const total = safeItems.reduce((sum, item) => sum + (Number(item.value) || 0), 0);
  const maxVal = Math.max(1, ...safeItems.map((item) => Number(item.value) || 0));

  if (safeItems.length === 0 || total === 0) {
    return <div className="cm-chart-empty">{emptyMessage}</div>;
  }

  if (orientation === "vertical") {
    return (
      <div className="cm-chart" role="img" aria-label={ariaLabel}>
        <div className="cm-chart-v-grid">
          {safeItems.map((item, idx) => {
            const val = Number(item.value) || 0;
            const heightPct = val > 0 ? Math.max(8, Math.round((val / maxVal) * 100)) : 0;
            const sharePct = total > 0 ? Math.round((val / total) * 100) : 0;
            const tone = item.tone || "amber";
            const isActive = activeIndex === idx;

            return (
              <div
                key={item.label}
                className="cm-chart-v-col"
                tabIndex={0}
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseLeave={() => setActiveIndex(null)}
                onFocus={() => setActiveIndex(idx)}
                onBlur={() => setActiveIndex(null)}
              >
                {isActive && (
                  <div className="cm-chart-tooltip" role="tooltip">
                    {item.label}: <strong>{val}</strong> ({sharePct}%)
                  </div>
                )}
                <span className="cm-chart-v-val">{val}</span>
                <div className="cm-chart-v-bar-wrap">
                  <div
                    className={`cm-chart-v-bar is-${tone}`}
                    style={{
                      height: `${heightPct}%`,
                      "--bar-index": idx,
                    }}
                  />
                </div>
                <span className="cm-chart-v-label" title={item.label}>
                  {item.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="cm-chart" role="img" aria-label={ariaLabel}>
      <div className="cm-chart-h-list">
        {safeItems.map((item, idx) => {
          const val = Number(item.value) || 0;
          const widthPct = val > 0 ? Math.max(4, Math.round((val / maxVal) * 100)) : 0;
          const sharePct = total > 0 ? Math.round((val / total) * 100) : 0;
          const tone = item.tone || "amber";
          const isActive = activeIndex === idx;

          return (
            <div
              key={item.label}
              className="cm-chart-h-row"
              tabIndex={0}
              onMouseEnter={() => setActiveIndex(idx)}
              onMouseLeave={() => setActiveIndex(null)}
              onFocus={() => setActiveIndex(idx)}
              onBlur={() => setActiveIndex(null)}
            >
              {isActive && (
                <div className="cm-chart-tooltip" role="tooltip">
                  {item.label}: <strong>{val}</strong> ({sharePct}% of total)
                </div>
              )}
              <span className="cm-chart-h-label" title={item.label}>
                {item.label}
              </span>
              <div className="cm-chart-h-track">
                <div
                  className={`cm-chart-h-fill is-${tone}`}
                  style={{
                    width: `${widthPct}%`,
                    "--bar-index": idx,
                  }}
                />
              </div>
              <span className="cm-chart-h-val">{val}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
