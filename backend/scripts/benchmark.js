// Before/after numbers for the "top zones" report. Run it when the stream is not running,
// so both versions see the same trips.
import "dotenv/config";

import { db } from "../src/config/clickhouse.js";
import { reports, topZonesFromTrips } from "../src/queries/reports.js";

const RUNS = 10;

const measure = async (name, query) => {
  const times = [];
  let last;

  for (let run = 0; run <= RUNS; run += 1) {
    const result = await db.query({ query, format: "JSON" });

    last = await result.json();
    if (run > 0) times.push(last.statistics.elapsed * 1000); // the first run only warms the cache
  }

  times.sort((a, b) => a - b);

  return {
    data: last.data,
    summary: {
      query: name,
      "median ms": Number(times[Math.floor(RUNS / 2)].toFixed(1)),
      "rows read": last.statistics.rows_read,
      "MB read": Number((last.statistics.bytes_read / 1e6).toFixed(2)),
    },
  };
};

await db.command({ query: "SYSTEM REFRESH VIEW zone_daily" });
await db.command({ query: "SYSTEM WAIT VIEW zone_daily" });

const before = await measure("before: trips FINAL", topZonesFromTrips);
const after = await measure("after: zone_daily", reports["top-zones"]);

console.table([before.summary, after.summary]);
console.log("Same answer:", JSON.stringify(before.data) === JSON.stringify(after.data));

await db.close();
