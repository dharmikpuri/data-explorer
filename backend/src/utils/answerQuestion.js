import { pickChart } from "./chart.js";
import { AppError } from "./errors.js";
import { questionToSql } from "./questionToSql.js";
import { runQuery } from "./runQuery.js";
import { cacheQuery, getCachedQuery } from "./sqlCache.js";
import { checkSql } from "./sqlGuard.js";
import { summarize } from "./summarize.js";

const MAX_TRIES = 2; // the first query plus one fix

const steps = { questionToSql, runQuery, summarize };

// question -> SQL -> guardrails -> database -> summary. Every stage is reported through
// send(event, data). The steps are a parameter so tests can run without Gemini and ClickHouse.
export const answerQuestion = async ({ question, signal, send }, { questionToSql, runQuery, summarize } = steps) => {
  const tokens = { input: 0, output: 0 };
  const addTokens = (used) => {
    tokens.input += used.input;
    tokens.output += used.output;
  };

  const cached = getCachedQuery(question);
  let failed = null;
  let query = null;
  let result = null;

  for (let attempt = 0; attempt < MAX_TRIES && !result; attempt += 1) {
    send("status", { text: failed ? "Fixing the query" : "Writing the query" });

    if (cached && !failed) {
      query = cached;
    } else {
      const answer = await questionToSql({ question, failed, signal });

      addTokens(answer.tokens);

      if (answer.name === "cannot_answer") {
        send("text", { text: answer.args.reason || "This question can't be answered from the taxi data." });
        return { tokens, cached: false, outcome: "cannot_answer" };
      }

      query = answer.args;
    }

    const check = checkSql(query.sql);

    if (query.sql) send("sql", { sql: query.sql });

    if (!check.ok && check.unsafe) {
      throw new AppError(400, "UNSAFE_QUERY", `Blocked: ${check.reason} This app can only read the taxi data.`);
    }

    if (check.ok) {
      send("status", { text: "Running the query" });

      const run = await runQuery(check.sql, signal);

      if (run.ok) {
        result = run;
      } else {
        console.warn(`[ask] query failed: ${run.reason}`);
        failed = { sql: query.sql, reason: run.reason };
      }
    } else {
      failed = { sql: query.sql ?? "", reason: check.reason };
    }
  }

  if (!result) {
    throw new AppError(
      422,
      "INVALID_QUERY",
      `I couldn't write a working query for this question. ${failed.reason} Try asking it in a different way.`,
    );
  }

  if (query !== cached) cacheQuery(question, query);

  send("result", {
    title: query.title || question,
    columns: result.columns,
    rows: result.rows,
    truncated: result.truncated,
    chart: pickChart(query.chart, result.columns, result.rows),
    elapsedMs: result.elapsedMs,
    rowsRead: result.rowsRead,
  });

  if (result.rows.length === 0) {
    send("text", { text: "The query worked, but no trips match this question." });
    return { tokens, cached: Boolean(cached), outcome: "empty" };
  }

  send("status", { text: "Writing the answer" });
  addTokens(await summarize({ question, rows: result.rows, signal, onText: (text) => send("text", { text }) }));

  return { tokens, cached: Boolean(cached), outcome: "answered" };
};
