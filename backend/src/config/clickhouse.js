import { ClickHouseLogLevel, createClient } from "@clickhouse/client";

const url = process.env.CLICKHOUSE_URL || "http://localhost:8123";
const database = "taxi";
const log = { level: ClickHouseLogLevel.OFF }; // errors are logged where they are handled

// Used by the loader, the worker and our own fixed queries.
export const db = createClient({
  url,
  database,
  log,
  username: "app",
  password: process.env.CLICKHOUSE_PASSWORD || "localdev",
  request_timeout: 60000,
  clickhouse_settings: { output_format_json_quote_64bit_integers: 0 },
});

// Used only for SQL written by the model. This user is read-only, sees a few columns and has
// time / row / memory limits set in the database (clickhouse/init/02_reader.sh).
export const readerDb = createClient({
  url,
  database,
  log,
  username: "llm_reader",
  password: process.env.CLICKHOUSE_READER_PASSWORD || "localreader",
  request_timeout: 10000,
});
