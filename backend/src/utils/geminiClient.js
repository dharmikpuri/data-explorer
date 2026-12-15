import { ApiError, GoogleGenAI } from "@google/genai";

import { AppError } from "./errors.js";
import { backoffMs, sleep } from "./retry.js";

const REQUEST_TIMEOUT_MS = 25000;
const TRIES_PER_MODEL = 2;

// Cheapest first. The next model is used only when one is out of quota or unavailable.
const MODELS = (process.env.GEMINI_MODELS || "gemini-3.5-flash-lite,gemini-2.5-flash,gemini-flash-lite-latest")
  .split(",")
  .map((model) => model.trim())
  .filter(Boolean);

let client;

const getClient = () => {
  if (!process.env.GEMINI_API_KEY) {
    throw new AppError(503, "AI_NOT_CONFIGURED", "GEMINI_API_KEY is missing. Add it to .env and restart the app.");
  }

  client ??= new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: { timeout: REQUEST_TIMEOUT_MS },
  });

  return client;
};

const callWithFallback = async (call, signal) => {
  const { models } = getClient();

  for (const model of MODELS) {
    for (let attempt = 0; attempt < TRIES_PER_MODEL; attempt += 1) {
      try {
        return await call(models, model);
      } catch (error) {
        if (signal?.aborted) throw error;

        const status = error instanceof ApiError ? error.status : null;

        console.warn(`[gemini] ${model} failed, status ${status ?? "none"}`);

        // Wrong key or bad request: another model won't help.
        if ([400, 401, 403].includes(status)) {
          throw new AppError(502, "AI_REJECTED", "The AI service rejected the request. Check GEMINI_API_KEY.");
        }

        if (status === 404 || status === 429) break; // next model

        await sleep(backoffMs(attempt));
      }
    }
  }

  throw new AppError(503, "AI_UNAVAILABLE", "The AI service is busy or out of quota. Please try again in a minute.");
};

export const generate = ({ contents, config, signal }) =>
  callWithFallback(
    (models, model) => models.generateContent({ model, contents, config: { ...config, abortSignal: signal } }),
    signal,
  );

export const generateStream = ({ contents, config, signal }) =>
  callWithFallback(
    (models, model) => models.generateContentStream({ model, contents, config: { ...config, abortSignal: signal } }),
    signal,
  );

export const countTokens = (usage) => ({
  input: usage?.promptTokenCount ?? 0,
  // thinking tokens are billed as output
  output: (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0),
});
