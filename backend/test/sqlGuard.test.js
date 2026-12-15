import { test } from "node:test";
import assert from "node:assert/strict";

import { checkSql } from "../src/utils/sqlGuard.js";

const allowed = [
  "SELECT count() FROM trips",
  "select toHour(pickup_at) AS hour, avg(fare_amount) FROM trips GROUP BY hour;",
  "SELECT z.zone, sum(t.total_amount) AS revenue FROM trips t JOIN zones z ON z.location_id = t.pu_location_id GROUP BY z.zone",
  "WITH daily AS (SELECT toDate(pickup_at) AS day, count() AS trips FROM trips GROUP BY day) SELECT * FROM daily",
  "SELECT count() FROM trips JOIN zones ON location_id = pu_location_id WHERE zone = 'Drop; delete -- here'",
  "SELECT count() AS `Total trips` FROM taxi.trips",
];

for (const sql of allowed) {
  test(`allows: ${sql.slice(0, 60)}`, () => assert.equal(checkSql(sql).ok, true));
}

const blocked = [
  ["DROP TABLE trips", true],
  ["DELETE FROM trips WHERE 1 = 1", true],
  ["INSERT INTO trips SELECT * FROM trips", true],
  ["SELECT 1; DROP TABLE trips", true],
  ["WITH x AS (SELECT 1) INSERT INTO trips SELECT * FROM x", true],
  ["SELECT * FROM system.users", true],
  ['SELECT * FROM "system"."users"', true],
  ["SELECT * FROM url('http://evil.example/x', 'CSV')", true],
  ["SELECT count() FROM trips SETTINGS max_execution_time = 0", true],
  ["SELECT * FROM trips INTO OUTFILE '/tmp/x'", true],
  ["SELECT count() FROM trips /* hi */", false],
  ["SELECT * FROM load_log", false],
  ["SELECT * FROM trips, zones", false],
  ["", false],
];

for (const [sql, unsafe] of blocked) {
  test(`blocks: ${sql || "(empty)"}`, () => {
    const result = checkSql(sql);

    assert.equal(result.ok, false);
    assert.equal(result.unsafe, unsafe);
    assert.ok(result.reason.length > 0);
  });
}
