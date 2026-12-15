// Replays trips from STREAM_FROM onwards as a live stream:
//   npm run stream -- --rate=1000 --limit=50000
import "dotenv/config";
import { parseArgs } from "node:util";
import { SendMessageCommand } from "@aws-sdk/client-sqs";

import { STREAM_FROM } from "../src/config/dataset.js";
import { QUEUE_URL, sqs } from "../src/config/sqs.js";
import { breakRow, toMessageBody } from "../src/utils/streamRows.js";
import { sleep, withRetry } from "../src/utils/retry.js";
import { getTripFile, readTrips } from "../src/utils/tripFile.js";

const { values } = parseArgs({
  options: {
    rate: { type: "string", default: "500" }, // rows per second
    limit: { type: "string", default: "0" }, // stop after this many trips, 0 = all
    duplicates: { type: "string", default: "2" }, // % of trips sent twice
    bad: { type: "string", default: "1" }, // % of extra malformed rows
    poison: { type: "string", default: "500" }, // every Nth message is not JSON at all, 0 = never
  },
});

const options = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, Number(value)]));

if (!(options.rate > 0) || Object.values(options).some((value) => !(value >= 0))) {
  console.error("Options must be positive numbers, for example --rate=500");
  process.exit(1);
}

const ROWS_PER_MESSAGE = 100; // about 45 KB of JSON, well under the 256 KB SQS limit
const chance = (percent) => Math.random() * 100 < percent;

const sent = { messages: 0, trips: 0, duplicates: 0, bad: 0, poison: 0 };
const startedAt = Date.now();
let rowsSent = 0;
let batch = [];

const send = (body) =>
  withRetry(() => sqs.send(new SendMessageCommand({ QueueUrl: QUEUE_URL, MessageBody: body })), {
    attempts: 5,
    label: "send",
  });

const flush = async () => {
  await send(toMessageBody(batch));
  sent.messages += 1;
  rowsSent += batch.length;
  batch = [];

  if (options.poison > 0 && sent.messages % options.poison === 0) {
    await send("this is not json");
    sent.poison += 1;
  }

  if (sent.messages % 50 === 0) console.log("sent", sent);

  // Wait until the clock catches up with the number of rows we should have sent by now.
  const aheadMs = (rowsSent / options.rate) * 1000 - (Date.now() - startedAt);

  if (aheadMs > 0) await sleep(aheadMs);
};

const add = async (row) => {
  batch.push(row);
  if (batch.length >= ROWS_PER_MESSAGE) await flush();
};

console.log(`Streaming to ${QUEUE_URL} at ${options.rate} rows/s`);

for await (const raw of readTrips(await getTripFile())) {
  if (raw.tpep_pickup_datetime < STREAM_FROM) continue;

  await add(raw);
  sent.trips += 1;

  if (chance(options.duplicates)) {
    await add(raw);
    sent.duplicates += 1;
  }

  if (chance(options.bad)) {
    await add(breakRow(raw));
    sent.bad += 1;
  }

  if (options.limit > 0 && sent.trips >= options.limit) break;
}

if (batch.length > 0) await flush();

console.log("Stream finished", sent);
