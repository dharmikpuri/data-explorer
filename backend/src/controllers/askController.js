import { answerQuestion } from "../utils/answerQuestion.js";
import { AppError } from "../utils/errors.js";

const MAX_QUESTION_LENGTH = 500;

// Streams the answer as server-sent events: status, sql, result, text, then done or error.
export const ask = async (req, res) => {
  const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";

  if (!question) throw new AppError(400, "VALIDATION", "Please type a question.");
  if (question.length > MAX_QUESTION_LENGTH) {
    throw new AppError(400, "VALIDATION", `Please keep the question under ${MAX_QUESTION_LENGTH} characters.`);
  }

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });

  // Stop the query and the model call when the user closes the page.
  const client = new AbortController();

  res.on("close", () => client.abort());

  const send = (event, data) => {
    if (!client.signal.aborted) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const { tokens, cached, outcome } = await answerQuestion({ question, signal: client.signal, send });

    console.log(`[ask] ${outcome} tokens in=${tokens.input} out=${tokens.output} cached=${cached}`);
    send("done", { tokens, cached });
  } catch (error) {
    if (client.signal.aborted) return;

    if (error instanceof AppError) {
      console.warn(`[ask] ${error.code}: ${error.message}`);
      send("error", { code: error.code, message: error.message });
    } else {
      console.error(error);
      send("error", { code: "SERVER_ERROR", message: "Something went wrong on our side. Please try again." });
    }
  }

  res.end();
};
