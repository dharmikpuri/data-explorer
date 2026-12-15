// The month the dataset covers. Rows with a pickup outside it are rejected.
// Taxi timestamps are NYC wall-clock time with no zone, we keep them as-is (stored as UTC).
export const DATA_FROM = new Date(process.env.DATA_FROM || "2026-01-01T00:00:00Z");
export const DATA_TO = new Date(process.env.DATA_TO || "2026-02-01T00:00:00Z");
