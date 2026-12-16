# Data Explorer

Ask questions about NYC yellow taxi trips in plain English and get a short answer, a chart and the SQL behind it. New trips keep streaming in while the app runs, so answers use the latest rows.

Dataset: [TLC yellow taxi trips, January 2026](https://www.nyc.gov/site/tlc/about/tlc-trip-record-data.page), 3,724,889 rows.

## Demo

[Demo video (3 min, no sound)](https://drive.google.com/file/d/1Cypm_dht7B8yr0ZYYIoqjrmLjXj5CVIW/view?usp=sharing)

- 0:00 producer streaming trips, with duplicates, bad rows and poison messages mixed in
- 0:08 the app, with the live trip count going up
- 0:19 worker logs: retries, rejected rows and totals
- 0:42 queue counts, poison messages in the dead-letter queue
- 1:00 top 10 pickup zones by revenue: answer, chart, table and SQL
- 1:31 day-over-day trip count and % change
- 2:04 "Delete all trips from January 5" is blocked
- 2:20 a question the data can't answer (weather)
- 2:46 README: the optimized query, 178 ms to 6 ms

| | |
|---|---|
| ![Home](docs/screenshots/home.png) | ![Top 10 pickup zones](docs/screenshots/top-zones.png) |
| ![Day over day](docs/screenshots/day-over-day.png) | ![Blocked query](docs/screenshots/blocked.png) |

## Setup

You need Docker and a free Gemini API key from https://aistudio.google.com/apikey.

```bash
cp .env.example .env          # add GEMINI_API_KEY
docker compose up --build     # app on http://localhost:8080
```

The first start downloads the parquet file (64 MB) and loads 1 to 21 January, about 2.4 million trips. On my laptop that took under 2 minutes. The app is usable while it loads. Wait for `Initial load done` in the `loader` logs, then start the live stream in a second terminal:

```bash
docker compose run --rm producer                          # 500 rows per second
docker compose run --rm producer --rate=2000 --limit=50000
```

Other commands:

```bash
docker compose logs -f worker                             # inserted / rejected / failed counts
docker compose exec api npm run queues                    # messages in the queue and the dead-letter queue
docker compose exec api npm run benchmark                 # before and after numbers
docker compose down -v                                    # remove everything, including the data
cd backend && npm install && npm test                     # unit tests, no Docker needed
```

## How it works

```
parquet ──► loader (1-21 Jan) ─────────────────────────┐
   └──────► producer (22-31 Jan) ──► SQS ──► worker ──►├─► ClickHouse
                                      └─► dead-letter  │       ▲
                                          queue        │       │ read-only user
React ──► Express ──► Gemini (question to SQL) ──► SQL checks ─┘
  ▲                                                            │
  └──────── streamed text, chart, SQL ◄── Gemini (summary) ◄───┘
```

| Folder | What is in it |
| --- | --- |
| `clickhouse/init` | tables and the read-only database user |
| `backend/scripts` | initial load, stream producer, benchmark |
| `backend/worker.js` | queue consumer |
| `backend/src` | API, validation, SQL checks, Gemini calls |
| `frontend` | React chat |

## Ingestion

- **Messages.** The producer sends 100 rows per SQS message. It also adds 2% duplicates, 1% malformed rows, and one message in 500 that is not JSON at all.
- **Bad rows.** Every row is validated on its own. A bad one is dropped and counted by reason, the rest of the batch is stored. On the real file 4.4% of rows are rejected: 125,845 for distance (zero, or over 200 miles), 37,089 for negative amounts, and 43 for wrong dates.
- **Retries.** An insert is tried 3 times with exponential backoff. If it still fails the message stays in the queue and comes back after 10, 20, 40 and 80 seconds.
- **Dead-letter queue.** After 5 failed deliveries SQS moves the message to `trips-dlq`. A message is deleted only after its rows are stored.
- **Idempotency.** The data has no trip id, so the id is a hash of all 20 fields. The table is a `ReplacingMergeTree` with that id in its sort key, so a duplicate or a full replay ends up as the same row. The real file has no two valid rows with the same id.
- **Real AWS.** The code uses the normal AWS SDK. Leave `SQS_ENDPOINT` empty, set `SQS_QUEUE_URL` and use normal credentials. The queue and its redrive policy would be created with Terraform instead of `elasticmq.conf`.

## Why ClickHouse

The questions are aggregations over millions of rows that touch two or three columns, and that is what a column store is good at. It also takes continuous inserts (`async_insert` groups the small ones), and it can enforce read-only access, column permissions, and time and row limits per user, which matters when a model writes the queries.

I also considered Postgres and DuckDB. Postgres is simpler and has real unique constraints, but it reads whole rows for these queries. DuckDB is fast, but only one process can write to the file, and here the worker and the API are separate.

Its limits:

- There is no unique constraint. `ReplacingMergeTree` removes duplicates later, in the background, so queries need `FINAL` to be exact, and that costs time.
- It doesn't like many tiny inserts, or frequent updates and deletes.
- It is not a fit for transactional data such as users or billing.

## Queries

The three queries are in `backend/src/queries/reports.js` and can be called directly: `/api/reports/hourly`, `/api/reports/top-zones`, `/api/reports/daily`.

**Optimized: top 10 pickup zones by revenue.** The first version reads every trip with `FINAL`. The optimized one reads `zone_daily`, a table with one row per day and zone.

| | Median time | Rows read |
| --- | --- | --- |
| Before (`trips FINAL`) | 178 ms | 2,406,366 |
| After (`zone_daily`) | 6 ms | 5,341 |

Measured with `npm run benchmark` on a laptop after the initial load (2,386,706 trips, median of 10 runs). Both versions return the same answer. What helped is the pre-aggregation: 450 times fewer rows to read, and no `FINAL`.

`zone_daily` is a *refreshable* materialized view, rebuilt every minute. A normal one adds rows up as they are inserted, so it would count duplicates twice. The trade-off is that this report can be a minute behind. Questions in the chat always read `trips`.

## AI layer and guardrails

Gemini has two tools: `run_query` (SQL, title, chart type and columns) and `cannot_answer` (a reason). It must call one of them, so the reply is always structured. A second, smaller call writes the summary from the result rows and is streamed.

1. **SQL checks in the API** (`sqlGuard.js`): one statement, must start with `SELECT` or `WITH`, only the `trips` and `zones` tables, no table functions such as `url()`, no `SETTINGS`.
2. **Database user** (`02_reader.sh`): even if a check misses something, `llm_reader` is read-only, can read only the listed columns, and has limits of 5 seconds, 500 returned rows and 1 GB of memory.

What the user sees when something goes wrong:

| Case | Response |
| --- | --- |
| Unsafe SQL | Blocked with the reason and the SQL. It never reaches the database and is not retried |
| Wrong SQL | The error goes back to the model once. If the second try fails too, a clear error |
| Not in the data, for example the weather | The model says so, no query runs |
| No matching rows | Says no trips match, no summary call |
| Gemini busy or out of quota | Retry, then the next model, then a clear error |

If a user asks to delete data, the prompt tells the model to pass the statement on instead of refusing it. Safety should not depend on the prompt, and this way the code makes the decision.

## Cost and scale

**Tokens per question.** Measured over 12 different questions with Gemini 3.5 Flash-Lite, both calls together, one of them with a corrected query: **1,109 input and 178 output tokens** on average. The API logs these numbers for every question (`[ask] answered tokens in=... out=...`).

**Cost of 1 million questions a month.** Paid tier, $0.30 per 1M input tokens and $2.50 per 1M output tokens (December 2026):

- Input: 1,109 × $0.30 = $333
- Output: 178 × $2.50 = $445
- Total: about **$780**, plus a server for ClickHouse, the API and the worker.

This assumes questions like the ones I tested, no cache hits, and the main model answering every time.

**What cuts the cost: caching the SQL.** The app remembers question → SQL for repeated questions and skips the first call. The query still runs, so the answer uses the latest rows. For "top 10 pickup zones by total revenue" this went from 1,004 input and 214 output tokens to 310 and 67, about 69% cheaper. If 30% of questions repeat, that saves roughly $170 a month (22%). The cache is in memory. With more than one API server it should move to Redis.

**What breaks first at 100x:**

1. **`FINAL` on the raw table.** With about 370 million trips a month, every chat question has to remove duplicates while reading. I would send common questions to pre-aggregated tables, partition by day, and let `FINAL` work on each partition separately.
2. **The single worker.** 50,000 rows per second needs several workers and bigger inserts. Running more workers is already safe, because a trip gets the same id wherever it is processed.
3. **`zone_daily`.** Rebuilding the whole month every minute gets slow. It should rebuild only the last days.
4. **The queue.** 500 messages per second works on SQS, but at about three requests per message it would cost roughly $1,500 a month. Larger messages or Kafka/Kinesis would be cheaper.

## With more time

- Follow-up questions ("and only for Brooklyn?"). Each question is independent now.
- A fixed set of questions with known answers, to measure how often the SQL is right.
- A table for rejected rows. Now they are only counted in the logs.
- Login and rate limits, needed before a public deployment.
