import { test } from "node:test";
import assert from "node:assert/strict";

import { makeTripId } from "../src/utils/tripId.js";
import { normalizeTrip } from "../src/utils/validateTrip.js";

// Shaped like a row from the parquet reader (Dates + BigInt for INT64 columns).
const makeRow = (overrides = {}) => ({
  VendorID: 2,
  tpep_pickup_datetime: new Date("2026-01-05T08:30:00Z"),
  tpep_dropoff_datetime: new Date("2026-01-05T08:47:00Z"),
  passenger_count: 1n,
  trip_distance: 3.2,
  RatecodeID: 1n,
  store_and_fwd_flag: "N",
  PULocationID: 161,
  DOLocationID: 236,
  payment_type: 1n,
  fare_amount: 17.7,
  extra: 0,
  mta_tax: 0.5,
  tip_amount: 4.54,
  tolls_amount: 0,
  improvement_surcharge: 1,
  total_amount: 26.99,
  congestion_surcharge: 2.5,
  Airport_fee: 0,
  cbd_congestion_fee: 0.75,
  ...overrides,
});

// What the worker gets after the producer sends the row through SQS.
const throughJson = (row) =>
  JSON.parse(JSON.stringify(row, (key, value) => (typeof value === "bigint" ? Number(value) : value)));

test("valid row is mapped to our columns", () => {
  const result = normalizeTrip(makeRow());

  assert.equal(result.ok, true);
  assert.equal(result.trip.pickup_at, "2026-01-05 08:30:00");
  assert.equal(result.trip.dropoff_at, "2026-01-05 08:47:00");
  assert.equal(result.trip.passenger_count, 1);
  assert.equal(result.trip.pu_location_id, 161);
  assert.equal(result.trip.airport_fee, 0);
  assert.match(result.trip.trip_id, /^\d+$/);
});

test("same trip gives the same id before and after JSON (initial load vs stream)", () => {
  const fromParquet = normalizeTrip(makeRow());
  const fromQueue = normalizeTrip(throughJson(makeRow()));

  assert.equal(fromQueue.ok, true);
  assert.equal(fromQueue.trip.trip_id, fromParquet.trip.trip_id);
});

test("missing optional values are allowed", () => {
  const result = normalizeTrip(
    makeRow({ passenger_count: null, RatecodeID: null, congestion_surcharge: null, Airport_fee: null }),
  );

  assert.equal(result.ok, true);
  assert.equal(result.trip.passenger_count, null);
  assert.equal(result.trip.airport_fee, null);
});

const badRows = [
  ["negative fare", { fare_amount: -12.5, total_amount: -15 }, "negative fare"],
  ["zero distance", { trip_distance: 0 }, "trip_distance is out of range"],
  ["huge distance", { trip_distance: 41250.3 }, "trip_distance is out of range"],
  ["pickup in another month", { tpep_pickup_datetime: new Date("2025-12-31T23:50:00Z") }, "pickup is outside the dataset month"],
  ["dropoff before pickup", { tpep_dropoff_datetime: new Date("2026-01-05T08:00:00Z") }, "dropoff is before pickup"],
  ["trip over 24 hours", { tpep_dropoff_datetime: new Date("2026-01-07T08:00:00Z") }, "trip is longer than 24 hours"],
  ["unknown zone", { PULocationID: 0 }, "PULocationID is out of range"],
  ["zone above 265", { DOLocationID: 300 }, "DOLocationID is out of range"],
  ["missing pickup", { tpep_pickup_datetime: null }, "tpep_pickup_datetime is not a valid date"],
  ["garbage date", { tpep_pickup_datetime: "not-a-date" }, "tpep_pickup_datetime is not a valid date"],
  ["text in a number column", { fare_amount: "N/A" }, "fare_amount is not a number"],
  ["missing fare", { fare_amount: undefined }, "fare_amount is missing"],
];

for (const [name, overrides, reason] of badRows) {
  test(`rejects: ${name}`, () => {
    assert.deepEqual(normalizeTrip(makeRow(overrides)), { ok: false, reason });
  });
}

test("rejects rows that are not objects", () => {
  assert.deepEqual(normalizeTrip(null), { ok: false, reason: "row is not an object" });
  assert.deepEqual(normalizeTrip("hello"), { ok: false, reason: "row is not an object" });
});

test("trip id changes when any field changes", () => {
  const base = normalizeTrip(makeRow()).trip;
  const otherTip = normalizeTrip(makeRow({ tip_amount: 4.55 })).trip;

  assert.notEqual(otherTip.trip_id, base.trip_id);
});

test("null and 0 give different ids", () => {
  const base = normalizeTrip(makeRow()).trip;

  assert.notEqual(makeTripId({ ...base, airport_fee: null }), makeTripId({ ...base, airport_fee: 0 }));
});

test("trip id fits in UInt64", () => {
  const id = BigInt(normalizeTrip(makeRow()).trip.trip_id);

  assert.ok(id >= 0n && id < 2n ** 64n);
});
