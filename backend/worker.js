import "dotenv/config";
import { ReceiveMessageCommand } from "@aws-sdk/client-sqs";

import { db } from "./src/config/clickhouse.js";
import { QUEUE_URL, sqs } from "./src/config/sqs.js";
import { handleMessage } from "./src/utils/ingest.js";
import { backoffMs, sleep } from "./src/utils/retry.js";

const LOG_EVERY_MS = 10000;

const totals = { messages: 0, failed: 0, inserted: 0, rejected: {} };
const stopping = new AbortController();
let receiveErrors = 0;
let lastLog = Date.now();

// Finish the messages in hand, then exit. Anything unfinished comes back from the queue.
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => stopping.abort());

console.log(`Worker listening on ${QUEUE_URL}`);

while (!stopping.signal.aborted) {
  let messages = [];

  try {
    const response = await sqs.send(
      new ReceiveMessageCommand({
        QueueUrl: QUEUE_URL,
        MaxNumberOfMessages: 10,
        WaitTimeSeconds: 20,
        MessageSystemAttributeNames: ["ApproximateReceiveCount"],
      }),
      { abortSignal: stopping.signal },
    );

    messages = response.Messages || [];
    receiveErrors = 0;
  } catch (error) {
    if (stopping.signal.aborted) break;

    console.warn(`receive failed: ${error.message}`);
    await sleep(backoffMs(Math.min(receiveErrors, 5)));
    receiveErrors += 1;
    continue;
  }

  const results = await Promise.all(
    messages.map((message) => handleMessage(message, { db, sqs, queueUrl: QUEUE_URL })),
  );

  for (const result of results) {
    totals.messages += 1;
    totals.inserted += result.inserted;
    if (!result.ok) totals.failed += 1;
    for (const [reason, count] of Object.entries(result.rejected)) {
      totals.rejected[reason] = (totals.rejected[reason] || 0) + count;
    }
  }

  if (results.length > 0 && Date.now() - lastLog > LOG_EVERY_MS) {
    console.log("worker totals", JSON.stringify(totals));
    lastLog = Date.now();
  }
}

await db.close();
console.log("Worker stopped", JSON.stringify(totals));
