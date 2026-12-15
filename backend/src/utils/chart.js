const isNumeric = (rows, column) =>
  rows.some((row) => typeof row[column] === "number") &&
  rows.every((row) => row[column] === null || typeof row[column] === "number");

// The model only suggests a chart. Drop it if the columns don't exist or aren't numbers.
export const pickChart = (suggested, columns, rows) => {
  const { type, x, y } = suggested ?? {};

  if (!["bar", "line"].includes(type) || rows.length < 2 || !columns.includes(x)) return null;

  const numeric = (Array.isArray(y) ? y : [y])
    .filter((column) => column !== x && columns.includes(column) && isNumeric(rows, column))
    .slice(0, 3);

  return numeric.length > 0 ? { type, x, y: numeric } : null;
};
