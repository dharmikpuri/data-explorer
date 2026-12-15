-- Runs once, the first time the ClickHouse container starts with an empty volume.

-- One row per trip. The source data has no trip id, so trip_id is a hash of the
-- raw fields (built by the loader/worker). ReplacingMergeTree keeps one row per
-- sort key when parts merge, so replaying the stream can't leave duplicates.
CREATE TABLE IF NOT EXISTS taxi.trips
(
    trip_id               UInt64,
    vendor_id             UInt8,
    pickup_at             DateTime,
    dropoff_at            DateTime,
    passenger_count       Nullable(UInt8),
    trip_distance         Float64,
    ratecode_id           Nullable(UInt8),
    store_and_fwd_flag    LowCardinality(String),
    pu_location_id        UInt16,
    do_location_id        UInt16,
    payment_type          UInt8,
    fare_amount           Decimal(10, 2),
    extra                 Decimal(10, 2),
    mta_tax               Decimal(10, 2),
    tip_amount            Decimal(10, 2),
    tolls_amount          Decimal(10, 2),
    improvement_surcharge Decimal(10, 2),
    total_amount          Decimal(10, 2),
    congestion_surcharge  Nullable(Decimal(10, 2)),
    airport_fee           Nullable(Decimal(10, 2)),
    cbd_congestion_fee    Nullable(Decimal(10, 2)),
    source                LowCardinality(String), -- 'initial' or 'stream'
    ingested_at           DateTime DEFAULT now()
)
ENGINE = ReplacingMergeTree
PARTITION BY toYYYYMM(pickup_at)
ORDER BY (toDate(pickup_at), trip_id);

-- Taxi zone names for pu_location_id / do_location_id (from taxi_zone_lookup.csv).
CREATE TABLE IF NOT EXISTS taxi.zones
(
    location_id  UInt16,
    borough      LowCardinality(String),
    zone         String,
    service_zone LowCardinality(String)
)
ENGINE = MergeTree
ORDER BY location_id;

-- Remembers that the initial load finished, so "docker compose up" doesn't repeat it.
CREATE TABLE IF NOT EXISTS taxi.load_log
(
    name        String,
    finished_at DateTime DEFAULT now()
)
ENGINE = MergeTree
ORDER BY name;

-- Pre-aggregated trips per day and pickup zone, used by the "top zones" report.
-- Rebuilt from trips FINAL every minute. A normal materialized view would add up rows as they
-- are inserted and count duplicates twice, a refreshable one can't.
CREATE MATERIALIZED VIEW IF NOT EXISTS taxi.zone_daily
REFRESH EVERY 1 MINUTE
ENGINE = MergeTree
ORDER BY (day, pu_location_id)
AS SELECT
    toDate(pickup_at) AS day,
    pu_location_id,
    count()           AS trips,
    sum(total_amount) AS revenue
FROM taxi.trips FINAL
GROUP BY day, pu_location_id;
