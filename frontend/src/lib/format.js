const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const full = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export const formatValue = (value) => {
  if (value === null || value === undefined) return "–";

  return typeof value === "number" ? full.format(value) : String(value);
};

export const formatTick = (value) => (Math.abs(value) >= 10000 ? compact.format(value) : full.format(value));

// avg_fare -> Avg fare
export const toLabel = (column) => {
  const text = column.replaceAll("_", " ");

  return text.charAt(0).toUpperCase() + text.slice(1);
};

// 2026-01-05 or 2026-01-05 00:00:00 -> Jan 5, everything else stays as it is
export const formatCategory = (value) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?: 00:00:00)?$/.exec(value);

  if (!match) return String(value ?? "Unknown");

  return new Date(`${match[1]}-${match[2]}-${match[3]}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
};
