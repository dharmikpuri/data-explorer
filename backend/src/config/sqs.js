import { SQSClient } from "@aws-sdk/client-sqs";

// Locally this points at ElasticMQ. On AWS leave SQS_ENDPOINT empty and the SDK uses the real
// service with the normal credential chain (env vars, instance role...).
const endpoint = process.env.SQS_ENDPOINT || undefined;

export const sqs = new SQSClient({
  region: process.env.AWS_REGION || "us-east-1",
  ...(endpoint && { endpoint }),
});

export const QUEUE_URL =
  process.env.SQS_QUEUE_URL || "http://localhost:9324/000000000000/trips-ingest";
