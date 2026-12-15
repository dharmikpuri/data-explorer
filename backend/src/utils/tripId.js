import { createHash } from "node:crypto";

// Order matters: changing it changes every id already stored.
const ID_FIELDS = [
  "vendor_id",
  "pickup_at",
  "dropoff_at",
  "passenger_count",
  "trip_distance",
  "ratecode_id",
  "store_and_fwd_flag",
  "pu_location_id",
  "do_location_id",
  "payment_type",
  "fare_amount",
  "extra",
  "mta_tax",
  "tip_amount",
  "tolls_amount",
  "improvement_surcharge",
  "total_amount",
  "congestion_surcharge",
  "airport_fee",
  "cbd_congestion_fee",
];

// The dataset has no trip id, so we hash every field of the cleaned row. The same trip
// always gets the same id, so a replayed or duplicated event lands on the same row.
// First 8 bytes of SHA-256 -> UInt64. Returned as a string because JSON numbers lose
// precision above 2^53.
export const makeTripId = (trip) => {
  const key = ID_FIELDS.map((field) => trip[field] ?? "").join("|");
  const hex = createHash("sha256").update(key).digest("hex").slice(0, 16);

  return BigInt(`0x${hex}`).toString();
};
