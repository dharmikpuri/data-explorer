// BigInt can't go into JSON, so INT64 columns are sent as plain numbers.
export const toMessageBody = (rows) =>
  JSON.stringify({ rows }, (key, value) => (typeof value === "bigint" ? Number(value) : value));

const BREAKERS = [
  (row) => ({ ...row, fare_amount: "N/A" }),
  (row) => ({ ...row, tpep_pickup_datetime: null }),
  (row) => ({ ...row, PULocationID: 9999 }),
  (row) => ({ ...row, trip_distance: -1 }),
  () => "garbage",
];

export const breakRow = (row) => BREAKERS[Math.floor(Math.random() * BREAKERS.length)](row);

export const parseMessageBody = (body) => {
  const rows = JSON.parse(body)?.rows;

  if (!Array.isArray(rows)) throw new Error("message has no rows array");

  return rows;
};
