import { DATA_FROM, DATA_TO } from "../config/dataset.js";
import { makeTripId } from "./tripId.js";

const MAX_DISTANCE_MILES = 200;
const MAX_DURATION_MS = 24 * 60 * 60 * 1000;
// taxi_zone_lookup.csv has ids 1-265 (264 and 265 are "Unknown" / "Outside of NYC")
const MIN_ZONE_ID = 1;
const MAX_ZONE_ID = 265;

class RowError extends Error {}

const fail = (reason) => {
  throw new RowError(reason);
};

// Parquet INT64 columns come out of the reader as BigInt, after JSON they are plain numbers.
const readNumber = (raw, field, { required = true } = {}) => {
  const value = raw[field];

  if (value === null || value === undefined) {
    if (required) fail(`${field} is missing`);
    return null;
  }

  if (typeof value === "bigint") return Number(value);
  if (typeof value === "number" && Number.isFinite(value)) return value;

  fail(`${field} is not a number`);
};

const readInt = (raw, field, min, max, options) => {
  const value = readNumber(raw, field, options);

  if (value === null) return null;
  if (!Number.isInteger(value) || value < min || value > max) {
    fail(`${field} is out of range`);
  }

  return value;
};

const readMoney = (raw, field, options) => {
  const value = readNumber(raw, field, options);

  return value === null ? null : Math.round(value * 100) / 100;
};

// Date objects from the parquet reader, ISO strings once the row went through JSON.
const readDate = (raw, field) => {
  const value = raw[field];
  const date = value instanceof Date ? value : typeof value === "string" ? new Date(value) : null;

  if (!date || Number.isNaN(date.getTime())) fail(`${field} is not a valid date`);

  return date;
};

// 2026-01-05T08:30:00.000Z -> 2026-01-05 08:30:00 (ClickHouse DateTime)
const toDateTime = (date) => date.toISOString().slice(0, 19).replace("T", " ");

const readFlag = (raw) => (raw.store_and_fwd_flag === "Y" || raw.store_and_fwd_flag === "N" ? raw.store_and_fwd_flag : "");

// Takes one raw trip (parquet column names) and returns either
// { ok: true, trip } with our column names + trip_id, or { ok: false, reason }.
// Never throws for bad data, so one bad row can't stop a batch.
export const normalizeTrip = (raw) => {
  try {
    if (!raw || typeof raw !== "object") fail("row is not an object");

    const pickup = readDate(raw, "tpep_pickup_datetime");
    const dropoff = readDate(raw, "tpep_dropoff_datetime");

    if (pickup < DATA_FROM || pickup >= DATA_TO) fail("pickup is outside the dataset month");
    if (dropoff < pickup) fail("dropoff is before pickup");
    if (dropoff - pickup > MAX_DURATION_MS) fail("trip is longer than 24 hours");

    const tripDistance = readNumber(raw, "trip_distance");

    if (tripDistance <= 0 || tripDistance > MAX_DISTANCE_MILES) fail("trip_distance is out of range");

    const trip = {
      vendor_id: readInt(raw, "VendorID", 1, 255),
      pickup_at: toDateTime(pickup),
      dropoff_at: toDateTime(dropoff),
      passenger_count: readInt(raw, "passenger_count", 0, 9, { required: false }),
      trip_distance: tripDistance,
      ratecode_id: readInt(raw, "RatecodeID", 1, 99, { required: false }),
      store_and_fwd_flag: readFlag(raw),
      pu_location_id: readInt(raw, "PULocationID", MIN_ZONE_ID, MAX_ZONE_ID),
      do_location_id: readInt(raw, "DOLocationID", MIN_ZONE_ID, MAX_ZONE_ID),
      payment_type: readInt(raw, "payment_type", 0, 6),
      fare_amount: readMoney(raw, "fare_amount"),
      extra: readMoney(raw, "extra"),
      mta_tax: readMoney(raw, "mta_tax"),
      tip_amount: readMoney(raw, "tip_amount"),
      tolls_amount: readMoney(raw, "tolls_amount"),
      improvement_surcharge: readMoney(raw, "improvement_surcharge"),
      total_amount: readMoney(raw, "total_amount"),
      congestion_surcharge: readMoney(raw, "congestion_surcharge", { required: false }),
      airport_fee: readMoney(raw, "Airport_fee", { required: false }),
      cbd_congestion_fee: readMoney(raw, "cbd_congestion_fee", { required: false }),
    };

    // Negative amounts are refunds / voided trips, not real rides.
    if (trip.fare_amount < 0 || trip.total_amount < 0) fail("negative fare");

    return { ok: true, trip: { trip_id: makeTripId(trip), ...trip } };
  } catch (error) {
    if (error instanceof RowError) return { ok: false, reason: error.message };
    throw error;
  }
};
