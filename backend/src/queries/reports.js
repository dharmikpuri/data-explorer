// The three fixed questions from the brief. FINAL makes ClickHouse ignore duplicates that are
// not merged away yet.

const hourly = `
  SELECT
    toHour(pickup_at) AS hour,
    count() AS trips,
    round(avg(trip_distance), 2) AS avg_distance_miles,
    round(avg(fare_amount), 2) AS avg_fare
  FROM trips FINAL
  GROUP BY hour
  ORDER BY hour`;

// First version of "top zones": reads every trip on every call.
export const topZonesFromTrips = `
  SELECT
    z.zone AS zone,
    z.borough AS borough,
    t.trips AS trips,
    t.revenue AS revenue
  FROM (
    SELECT pu_location_id, count() AS trips, sum(total_amount) AS revenue
    FROM trips FINAL
    GROUP BY pu_location_id
    ORDER BY revenue DESC
    LIMIT 10
  ) AS t
  LEFT JOIN zones AS z ON z.location_id = t.pu_location_id
  ORDER BY revenue DESC`;

// Optimized version: same answer from the per-day totals, at most a minute old.
const topZones = `
  SELECT
    z.zone AS zone,
    z.borough AS borough,
    t.trips AS trips,
    t.revenue AS revenue
  FROM (
    SELECT pu_location_id, sum(zone_daily.trips) AS trips, sum(zone_daily.revenue) AS revenue
    FROM zone_daily
    GROUP BY pu_location_id
    ORDER BY revenue DESC
    LIMIT 10
  ) AS t
  LEFT JOIN zones AS z ON z.location_id = t.pu_location_id
  ORDER BY revenue DESC`;

const daily = `
  SELECT
    day,
    trips,
    round((trips - previous) / previous * 100, 2) AS change_percent
  FROM (
    SELECT
      day,
      trips,
      lagInFrame(toNullable(trips)) OVER (
        ORDER BY day ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING
      ) AS previous
    FROM (
      SELECT toDate(pickup_at) AS day, count() AS trips
      FROM trips FINAL
      GROUP BY day
    )
  )
  ORDER BY day`;

export const reports = { hourly, "top-zones": topZones, daily };
