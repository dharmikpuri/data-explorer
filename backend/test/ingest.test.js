import { test } from "node:test";
import assert from "node:assert/strict";

import { handleMessage } from "../src/utils/ingest.js";
import { breakRow, toMessageBody } from "../src/utils/streamRows.js";

const row = {
  VendorID: 2,
  tpep_pickup_datetime: new Date("2026-01-25T10:00:00Z"),
  tpep_dropoff_datetime: new Date("2026-01-25T10:12:00Z"),
  passenger_count: 1n,
  trip_distance: 2.1,
  RatecodeID: 1n,
  store_and_fwd_flag: "N",
  PULocationID: 161,
  DOLocationID: 236,
  payment_type: 1n,
  fare_amount: 12.1,
  extra: 0,
  mta_tax: 0.5,
  tip_amount: 2,
  tolls_amount: 0,
  improvement_surcharge: 1,
  total_amount: 15.6,
  congestion_surcharge: 2.5,
  Airport_fee: 0,
  cbd_congestion_fee: 0.75,
};

// Fake database and queue. failTimes = how many inserts fail before one works.
const setup = ({ failTimes = 0 } = {}) => {
  const calls = { inserts: [], attempts: 0, commands: [] };

  return {
    calls,
    db: {
      insert: async ({ values }) => {
        calls.attempts += 1;
        if (calls.attempts <= failTimes) throw new Error("db down");
        calls.inserts.push(values);
      },
    },
    sqs: {
      send: async (command) => calls.commands.push({ name: command.constructor.name, input: command.input }),
    },
    queueUrl: "http://queue",
  };
};

const message = (body, receiveCount = 1) => ({
  MessageId: "m1",
  ReceiptHandle: "r1",
  Body: body,
  Attributes: { ApproximateReceiveCount: String(receiveCount) },
});

test("bad rows are dropped, good rows in the same message are stored", async () => {
  const context = setup();
  const result = await handleMessage(message(toMessageBody([row, breakRow(row), row, "garbage"])), context);

  assert.equal(result.inserted, 2);
  assert.equal(Object.values(result.rejected).reduce((sum, count) => sum + count, 0), 2);
  assert.deepEqual(context.calls.commands.map((call) => call.name), ["DeleteMessageCommand"]);
});

test("a duplicated or replayed row gets the same trip id", async () => {
  const context = setup();

  await handleMessage(message(toMessageBody([row, row])), context);
  await handleMessage(message(toMessageBody([row])), context);

  const ids = context.calls.inserts.flat().map((trip) => trip.trip_id);

  assert.equal(ids.length, 3);
  assert.equal(new Set(ids).size, 1);
});

test("a short database failure is retried and the message is deleted", async () => {
  const context = setup({ failTimes: 1 });
  const result = await handleMessage(message(toMessageBody([row])), context);

  assert.equal(result.ok, true);
  assert.equal(context.calls.attempts, 2);
  assert.equal(context.calls.commands[0].name, "DeleteMessageCommand");
});

test("when the database stays down the message is kept and delayed", async () => {
  const context = setup({ failTimes: 99 });
  const result = await handleMessage(message(toMessageBody([row]), 3), context);

  assert.equal(result.ok, false);
  assert.equal(context.calls.attempts, 3);
  assert.equal(context.calls.commands.length, 1);
  assert.equal(context.calls.commands[0].name, "ChangeMessageVisibilityCommand");
  assert.equal(context.calls.commands[0].input.VisibilityTimeout, 40);
});

test("a message that is not JSON is never deleted, so it ends up in the dead-letter queue", async () => {
  const context = setup();
  const result = await handleMessage(message("this is not json"), context);

  assert.equal(result.ok, false);
  assert.equal(context.calls.attempts, 0);
  assert.equal(context.calls.commands[0].name, "ChangeMessageVisibilityCommand");
});
