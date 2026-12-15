import { test } from "node:test";
import assert from "node:assert/strict";

import { answerQuestion } from "../src/utils/answerQuestion.js";

const GOOD_SQL = "SELECT toHour(pickup_at) AS hour, count() AS trips FROM trips GROUP BY hour";
const tokens = { input: 100, output: 10 };
const runCall = (sql) => ({
  name: "run_query",
  args: { sql, title: "Trips", chart: { type: "bar", x: "hour", y: ["trips"] } },
  tokens,
});
const okResult = {
  ok: true,
  columns: ["hour", "trips"],
  rows: [{ hour: 0, trips: 5 }, { hour: 1, trips: 3 }],
  truncated: false,
  elapsedMs: 4,
  rowsRead: 8,
};

// answers = what the model returns on each call, results = what the database returns on each run
const run = async (question, { answers, results = [] }) => {
  const events = [];
  const calls = { model: [], sql: [] };
  const steps = {
    questionToSql: async (input) => {
      calls.model.push(input);
      return answers[calls.model.length - 1];
    },
    runQuery: async (sql) => {
      calls.sql.push(sql);
      return results[calls.sql.length - 1];
    },
    summarize: async ({ onText }) => {
      onText("Summary.");
      return tokens;
    },
  };
  const promise = answerQuestion({ question, send: (event, data) => events.push({ event, data }) }, steps);

  return { events, calls, promise };
};

const names = (events) => events.map(({ event }) => event).filter((event) => event !== "status");

test("normal question: sql, result with chart, text", async () => {
  const { events, promise } = await run("q normal", { answers: [runCall(GOOD_SQL)], results: [okResult] });
  const outcome = await promise;

  assert.deepEqual(names(events), ["sql", "result", "text"]);
  assert.deepEqual(events.find(({ event }) => event === "result").data.chart, { type: "bar", x: "hour", y: ["trips"] });
  assert.deepEqual(outcome.tokens, { input: 200, output: 20 });
});

test("unsafe sql never reaches the database and is not retried", async () => {
  const { calls, promise } = await run("q unsafe", { answers: [runCall("DROP TABLE trips")] });

  await assert.rejects(promise, { code: "UNSAFE_QUERY" });
  assert.equal(calls.sql.length, 0);
  assert.equal(calls.model.length, 1);
});

test("a failed query goes back to the model once with the error", async () => {
  const { calls, promise } = await run("q repair", {
    answers: [runCall("SELECT count() FROM rides"), runCall(GOOD_SQL)],
    results: [okResult],
  });

  await promise;
  assert.match(calls.model[1].failed.reason, /rides/);
  assert.equal(calls.sql.length, 1);
});

test("gives up with a clear error after the second failure", async () => {
  const failure = { ok: false, reason: "Unknown column speed." };
  const { calls, promise } = await run("q broken", {
    answers: [runCall(GOOD_SQL), runCall(GOOD_SQL)],
    results: [failure, failure],
  });

  await assert.rejects(promise, { code: "INVALID_QUERY" });
  assert.equal(calls.model.length, 2);
});

test("a question the data can't answer gets a reason and no query", async () => {
  const { events, calls, promise } = await run("q weather", {
    answers: [{ name: "cannot_answer", args: { reason: "No weather data." }, tokens }],
  });

  assert.equal((await promise).outcome, "cannot_answer");
  assert.deepEqual(names(events), ["text"]);
  assert.equal(calls.sql.length, 0);
});

test("empty result skips the summary call", async () => {
  const { promise } = await run("q empty", { answers: [runCall(GOOD_SQL)], results: [{ ...okResult, rows: [] }] });
  const outcome = await promise;

  assert.equal(outcome.outcome, "empty");
  assert.deepEqual(outcome.tokens, tokens);
});

test("a repeated question uses the cached sql but runs the query again", async () => {
  await (await run("Trips per hour?", { answers: [runCall(GOOD_SQL)], results: [okResult] })).promise;

  const { calls, promise } = await run("trips per  hour", { answers: [], results: [okResult] });

  assert.equal((await promise).cached, true);
  assert.equal(calls.model.length, 0);
  assert.equal(calls.sql.length, 1);
});
