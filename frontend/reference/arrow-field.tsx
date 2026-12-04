// Decorative `>` field, drawn as paths so low-contrast ornaments are not read as prose.
const arrowPaths = Array.from({ length: 19 }, (_, row) => {
  const inset = Math.abs(row - 9);
  return Array.from({ length: 30 }, (_, col) => {
    const local = col % 10;
    if (local < inset * 0.65 || local >= inset * 0.65 + 3) return "";
    const x = col * 14 + 3,
      y = row * 24 + 8;
    return `M${x} ${y}l5 3-5 3`;
  }).join(" ");
}).join(" ");
export function ArrowField() {
  return (
    <div className="arrow-field" aria-hidden="true">
      <svg
        viewBox="0 0 432 456"
        width="432"
        height="456"
        fill="none"
        focusable="false"
      >
        <path d={arrowPaths} stroke="currentColor" strokeWidth=".8" />
      </svg>
    </div>
  );
}
export function PercentageBars() {
  return (
    <div className="percentage-bars" aria-hidden="true">
      {Array.from({ length: 100 }, (_, i) => (
        <i key={i} className={i < 31 ? "filled" : ""} />
      ))}
    </div>
  );
}
