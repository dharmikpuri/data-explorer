// The month the dataset covers. Rows with a pickup outside it are rejected.
// Taxi timestamps are NYC wall-clock time with no zone, we keep them as-is (stored as UTC).
export const DATA_FROM = new Date(process.env.DATA_FROM || "2026-01-01T00:00:00Z");
export const DATA_TO = new Date(process.env.DATA_TO || "2026-02-01T00:00:00Z");

// Trips before this go in with the initial load, the rest is replayed as the live stream.
export const STREAM_FROM = new Date(process.env.STREAM_FROM || "2026-01-22T00:00:00Z");

export const DATASET_URL =
  process.env.DATASET_URL ||
  "https://d37ci6vzurychx.cloudfront.net/trip-data/yellow_tripdata_2026-01.parquet";
export const ZONES_URL =
  process.env.ZONES_URL || "https://d37ci6vzurychx.cloudfront.net/misc/taxi_zone_lookup.csv";
export const DATA_DIR = process.env.DATA_DIR || "../data";
