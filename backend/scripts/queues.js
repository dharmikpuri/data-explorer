// Shows how many messages are in the main queue and the dead-letter queue.
import "dotenv/config";
import { GetQueueAttributesCommand } from "@aws-sdk/client-sqs";

import { QUEUE_URL, sqs } from "../src/config/sqs.js";

const DLQ_URL = process.env.SQS_DLQ_URL || QUEUE_URL.replace("trips-ingest", "trips-dlq");

const count = async (url) => {
  const { Attributes } = await sqs.send(
    new GetQueueAttributesCommand({
      QueueUrl: url,
      AttributeNames: ["ApproximateNumberOfMessages", "ApproximateNumberOfMessagesNotVisible"],
    }),
  );

  return {
    waiting: Number(Attributes.ApproximateNumberOfMessages),
    "in progress or waiting for retry": Number(Attributes.ApproximateNumberOfMessagesNotVisible),
  };
};

console.table({ "trips-ingest": await count(QUEUE_URL), "trips-dlq": await count(DLQ_URL) });
