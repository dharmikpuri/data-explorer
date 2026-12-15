# Data Explorer

Ask questions about NYC taxi trips in plain English and get back a chart and a short answer. New trips keep streaming in while the app runs, so answers use the latest rows.

> Work in progress. Setup steps, design notes and numbers get added as each part is done.

## Stack so far

- **ClickHouse** for trip storage and analytical queries
- **ElasticMQ** as a local SQS-compatible queue (the code talks to it through the AWS SDK)
