import { FunctionCallingConfigMode } from "@google/genai";

import { countTokens, generate } from "./geminiClient.js";

const SYSTEM_PROMPT = `You turn questions about NYC yellow taxi trips into one ClickHouse query.

Table trips (one row per trip, January 2026, new rows keep arriving):
pickup_at DateTime, dropoff_at DateTime (NYC local time), passenger_count Nullable, trip_distance (miles),
pu_location_id, do_location_id (pickup / dropoff zone),
payment_type (0 flex fare, 1 credit card, 2 cash, 3 no charge, 4 dispute, 5 unknown, 6 voided),
fare_amount, tip_amount, tolls_amount, total_amount, congestion_surcharge, airport_fee, cbd_congestion_fee (USD)

Table zones: location_id, borough (Manhattan, Queens, Brooklyn, Bronx, Staten Island, EWR), zone

Rules:
- Always call exactly one function.
- Use only these tables and columns. Name columns, never use SELECT * on a table.
- "Revenue" means sum(total_amount). "Latest" is relative to max(pickup_at), not today.
- Show zone names instead of ids by joining zones.
- Give computed columns short snake_case names and round decimals to 2 places.
- For a change between days, also return the percentage change. Get the previous value with lagInFrame(toNullable(x)) OVER (ORDER BY day ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING).
- Return at most 50 rows unless the question needs more. Sort time series by time.
- No comments, SETTINGS or FORMAT.
- Cash tips are not recorded, so tip questions should use payment_type = 1.
- If the data can't answer the question (weather, drivers, other cities, other months, small talk), call cannot_answer. Never guess.
- If the user asks to change or delete data, pass that statement to run_query as it is. The server decides what is allowed and will refuse it.`;

const tools = [
  {
    functionDeclarations: [
      {
        name: "run_query",
        description: "Run one ClickHouse query and show the result to the user.",
        parametersJsonSchema: {
          type: "object",
          properties: {
            sql: { type: "string" },
            title: { type: "string", description: "Short title for the result" },
            chart: {
              type: "object",
              properties: {
                type: {
                  type: "string",
                  enum: ["bar", "line", "none"],
                  description: "line for a time series, bar for comparing groups, none for a single value",
                },
                x: { type: "string", description: "Result column for the x axis" },
                y: {
                  type: "array",
                  items: { type: "string" },
                  description: "1 to 3 numeric result columns",
                },
              },
              required: ["type"],
            },
          },
          required: ["sql", "title", "chart"],
        },
      },
      {
        name: "cannot_answer",
        description: "Use when the question can't be answered from the two tables.",
        parametersJsonSchema: {
          type: "object",
          properties: {
            reason: { type: "string", description: "One or two friendly sentences for the user" },
          },
          required: ["reason"],
        },
      },
    ],
  },
];

// failed = { sql, reason } from the previous try, so the model can correct it.
// Returns { name: "run_query" | "cannot_answer" | null, args, tokens }.
export const questionToSql = async ({ question, failed, signal }) => {
  const text = failed
    ? `${question}\n\nYour previous query failed.\nQuery: ${failed.sql}\nError: ${failed.reason}\nFix it.`
    : question;

  const response = await generate({
    contents: [{ role: "user", parts: [{ text }] }],
    config: {
      systemInstruction: SYSTEM_PROMPT,
      temperature: 0,
      tools,
      toolConfig: { functionCallingConfig: { mode: FunctionCallingConfigMode.ANY } },
    },
    signal,
  });

  const call = response.functionCalls?.[0];

  return { name: call?.name ?? null, args: call?.args ?? {}, tokens: countTokens(response.usageMetadata) };
};
