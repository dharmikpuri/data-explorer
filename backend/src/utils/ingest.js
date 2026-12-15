import { ChangeMessageVisibilityCommand, DeleteMessageCommand } from "@aws-sdk/client-sqs";

import { withRetry } from "./retry.js";
import { parseMessageBody } from "./streamRows.js";
import { normalizeTrip } from "./validateTrip.js";

// 10 s, 20 s, 40 s... before SQS hands a failed message out again.
const redeliveryDelay = (receiveCount) => Math.min(10 * 2 ** (receiveCount - 1), 300);

const saveRows = async (db, rows) => {
  await withRetry(
    () =>
      db.insert({
        table: "trips",
        values: rows,
        format: "JSONEachRow",
        // ClickHouse groups these small inserts into bigger parts and answers once they are stored.
        clickhouse_settings: { async_insert: 1, wait_for_async_insert: 1 },
        abort_signal: AbortSignal.timeout(6000),
      }),
    { attempts: 3, label: "insert" },
  );
};

// Handles one SQS message. It is deleted only after its rows are stored. On failure we leave it
// in the queue, and after 5 receives SQS moves it to the dead-letter queue.
export const handleMessage = async (message, { db, sqs, queueUrl }) => {
  const receipt = { QueueUrl: queueUrl, ReceiptHandle: message.ReceiptHandle };

  try {
    const trips = [];
    const rejected = {};

    for (const raw of parseMessageBody(message.Body)) {
      const result = normalizeTrip(raw);

      if (result.ok) trips.push({ ...result.trip, source: "stream" });
      else rejected[result.reason] = (rejected[result.reason] || 0) + 1;
    }

    if (trips.length > 0) await saveRows(db, trips);
    await sqs.send(new DeleteMessageCommand(receipt));

    return { ok: true, inserted: trips.length, rejected };
  } catch (error) {
    const receiveCount = Number(message.Attributes?.ApproximateReceiveCount || 1);

    console.error(`message ${message.MessageId} failed (receive ${receiveCount}): ${error.message}`);

    try {
      await sqs.send(
        new ChangeMessageVisibilityCommand({ ...receipt, VisibilityTimeout: redeliveryDelay(receiveCount) }),
      );
    } catch (visibilityError) {
      // Not a problem: the default visibility timeout brings the message back anyway.
      console.warn(`could not delay message ${message.MessageId}: ${visibilityError.message}`);
    }

    return { ok: false, inserted: 0, rejected: {} };
  }
};
