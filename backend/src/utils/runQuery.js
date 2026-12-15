import { readerDb } from "../config/clickhouse.js";

const MAX_ROWS = 500;

// Short, safe text for the errors a wrong query usually causes.
const explain = (error) => {
  const message = String(error?.message || "");

  if (error?.type === "TIMEOUT_EXCEEDED" || /timeout/i.test(message)) return "The query took longer than 5 seconds.";
  if (error?.type === "TOO_MANY_ROWS" || error?.type === "MEMORY_LIMIT_EXCEEDED") return "The query needs to read too much data.";
  if (error?.type === "ACCESS_DENIED") return "The query uses a table or column that is not available.";

  return message.split("\n")[0].slice(0, 300);
};

// Runs a checked query as the read-only user. Wrong SQL comes back as { ok: false, reason },
// a database that can't be reached is thrown.
export const runQuery = async (sql, signal) => {
  try {
    const result = await readerDb.query({ query: sql, format: "JSON", abort_signal: signal });
    const { meta, data, statistics } = await result.json();

    return {
      ok: true,
      columns: meta.map((column) => column.name),
      rows: data.slice(0, MAX_ROWS),
      truncated: data.length >= MAX_ROWS,
      elapsedMs: Math.round(statistics.elapsed * 1000),
      rowsRead: statistics.rows_read,
    };
  } catch (error) {
    if (signal?.aborted || /ECONNREFUSED|ENOTFOUND|ECONNRESET/.test(error?.code ?? "")) throw error;

    return { ok: false, reason: explain(error) };
  }
};
