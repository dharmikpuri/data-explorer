// Loads zones and all trips before STREAM_FROM. Safe to run again: it skips a finished load,
// and a half-finished one is simply repeated (same trip ids, so no duplicates).
import "dotenv/config";

import { db } from "../src/config/clickhouse.js";
import { STREAM_FROM, ZONES_URL } from "../src/config/dataset.js";
import { withRetry } from "../src/utils/retry.js";
import { getTripFile, readTrips } from "../src/utils/tripFile.js";
import { normalizeTrip } from "../src/utils/validateTrip.js";

const BATCH_SIZE = 50000;

const firstRow = async (query) => {
  const result = await db.query({ query, format: "JSONEachRow" });

  return (await result.json())[0];
};

const loadZones = () =>
  db.command({
    query: `
      INSERT INTO zones
      SELECT LocationID, Borough, Zone, service_zone
      FROM url({url:String}, 'CSVWithNames', 'LocationID UInt16, Borough String, Zone String, service_zone String')`,
    query_params: { url: ZONES_URL },
  });

const insertBatch = (rows) =>
  withRetry(() => db.insert({ table: "trips", values: rows, format: "JSONEachRow" }), {
    attempts: 5,
    label: "insert",
  });

const loadTrips = async () => {
  const rejected = {};
  let batch = [];
  let loaded = 0;

  for await (const raw of readTrips(await getTripFile())) {
    if (raw.tpep_pickup_datetime >= STREAM_FROM) continue;

    const result = normalizeTrip(raw);

    if (!result.ok) {
      rejected[result.reason] = (rejected[result.reason] || 0) + 1;
      continue;
    }

    batch.push({ ...result.trip, source: "initial" });

    if (batch.length === BATCH_SIZE) {
      await insertBatch(batch);
      loaded += batch.length;
      batch = [];
      if (loaded % 500000 === 0) console.log(`${loaded} trips loaded`);
    }
  }

  if (batch.length > 0) {
    await insertBatch(batch);
    loaded += batch.length;
  }

  console.log(`Initial load done: ${loaded} trips. Rejected:`, rejected);
};

const { zones } = await firstRow("SELECT count() AS zones FROM zones");

if (zones === 0) await withRetry(loadZones, { label: "zones load" });

const { done } = await firstRow("SELECT count() AS done FROM load_log WHERE name = 'initial'");

if (done > 0) {
  console.log("Initial load already done, nothing to do.");
} else {
  await loadTrips();
  await db.insert({ table: "load_log", values: [{ name: "initial" }], format: "JSONEachRow" });
  await db.command({ query: "SYSTEM REFRESH VIEW zone_daily" });
}

await db.close();
