import { useEffect, useRef, useState } from "react";
import { askQuestion } from "./api/ask";
import Answer from "./components/Answer";
import Composer from "./components/Composer";
import LiveBadge from "./components/LiveBadge";

const SUGGESTIONS = [
  "Average trip distance and fare by hour of day",
  "Top 10 pickup zones by total revenue",
  "How did the number of trips change day over day?",
  "What share of trips is paid by credit card?",
];

const newAnswer = () => ({ status: "Sending", text: "", sql: "", result: null, error: null, done: false });

const applyEvent = (answer, name, data) => {
  if (name === "status") return { ...answer, status: data.text };
  if (name === "sql") return { ...answer, sql: data.sql };
  if (name === "result") return { ...answer, result: data };
  if (name === "text") return { ...answer, text: answer.text + data.text };
  if (name === "error") return { ...answer, error: data, done: true };
  if (name === "done") return { ...answer, done: true };
  return answer;
};

export default function App() {
  const [messages, setMessages] = useState([]); // { id, question, answer }
  const [busy, setBusy] = useState(false);
  const requestRef = useRef(null);
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  const updateAnswer = (id, change) =>
    setMessages((current) =>
      current.map((message) => (message.id === id ? { ...message, answer: change(message.answer) } : message)),
    );

  const ask = async (question, retryId) => {
    const id = retryId ?? crypto.randomUUID();
    const request = new AbortController();

    requestRef.current = request;
    setBusy(true);

    if (retryId) updateAnswer(id, newAnswer);
    else setMessages((current) => [...current, { id, question, answer: newAnswer() }]);

    try {
      await askQuestion(question, {
        signal: request.signal,
        onEvent: (name, data) => updateAnswer(id, (answer) => applyEvent(answer, name, data)),
      });
      // The connection can drop before "done" or "error" arrives.
      updateAnswer(id, (answer) =>
        answer.done ? answer : { ...answer, done: true, error: { message: "The connection was lost. Please try again." } },
      );
    } catch (error) {
      const message = request.signal.aborted ? "Stopped." : error.message;

      updateAnswer(id, (answer) => ({ ...answer, done: true, error: { message } }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app">
      <header>
        <h1>Data Explorer</h1>
        <LiveBadge />
      </header>

      <main>
        {messages.length === 0 && (
          <section className="welcome">
            <h2>Ask about NYC yellow taxi trips</h2>
            <p>January 2026. You get a short answer, a chart and the SQL behind it.</p>
            <div className="suggestions">
              {SUGGESTIONS.map((suggestion) => (
                <button key={suggestion} type="button" onClick={() => ask(suggestion)}>
                  {suggestion}
                </button>
              ))}
            </div>
          </section>
        )}

        {messages.map(({ id, question, answer }) => (
          <section key={id} className="exchange">
            <p className="question">{question}</p>
            <Answer message={answer} busy={busy} onRetry={() => ask(question, id)} />
          </section>
        ))}
        <div ref={endRef} />
      </main>

      <footer>
        <Composer busy={busy} onSend={ask} onStop={() => requestRef.current?.abort()} />
      </footer>
    </div>
  );
}
