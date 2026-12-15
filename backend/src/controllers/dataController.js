import { db } from "../config/clickhouse.js";
import { reports } from "../queries/reports.js";
import { AppError } from "../utils/errors.js";

const readRows = async (query) => {
  const result = await db.query({ query, format: "JSONEachRow" });

  return result.json();
};

// Small numbers for the "live" badge in the header.
export const getStats = async (req, res) => {
  const [stats] = await readRows(`
    SELECT
      count() AS trips,
      countIf(source = 'stream') AS streamed,
      dateDiff('second', max(ingested_at), now()) AS seconds_since_insert
    FROM trips FINAL`);

  res.json({ success: true, ...stats });
};

export const getReport = async (req, res) => {
  const { name } = req.params;

  if (!Object.hasOwn(reports, name)) {
    throw new AppError(404, "NOT_FOUND", `Unknown report. Try one of: ${Object.keys(reports).join(", ")}`);
  }

  res.json({ success: true, rows: await readRows(reports[name]) });
};
