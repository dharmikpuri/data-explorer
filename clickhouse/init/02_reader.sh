#!/bin/bash
set -e

# User for SQL written by the model. Even if the checks in the API miss something, the database
# only lets this user read these columns, within these limits. readonly = 1 also means a query
# can't change the limits with its own SETTINGS.
clickhouse-client --user "$CLICKHOUSE_USER" --password "$CLICKHOUSE_PASSWORD" --multiquery <<SQL
CREATE USER IF NOT EXISTS llm_reader IDENTIFIED BY '${CLICKHOUSE_READER_PASSWORD}'
SETTINGS
    readonly = 1,
    max_execution_time = 5,
    limit = 500, -- rows returned. max_result_rows alone only stops after a whole block (65k rows)
    max_rows_to_read = 100000000,
    max_memory_usage = 1000000000,
    final = 1, -- count every trip once, even if a duplicate is not merged away yet
    output_format_json_quote_64bit_integers = 0;

GRANT SELECT(
    pickup_at, dropoff_at, passenger_count, trip_distance, pu_location_id, do_location_id,
    payment_type, fare_amount, tip_amount, tolls_amount, total_amount, congestion_surcharge,
    airport_fee, cbd_congestion_fee
) ON taxi.trips TO llm_reader;

GRANT SELECT(location_id, borough, zone) ON taxi.zones TO llm_reader;
SQL
