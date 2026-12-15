import { useState } from "react";
import { ArrowUp, Square } from "lucide-react";

export default function Composer({ busy, onSend, onStop }) {
  const [question, setQuestion] = useState("");

  const submit = (event) => {
    event.preventDefault();
    if (busy || !question.trim()) return;
    onSend(question.trim());
    setQuestion("");
  };

  return (
    <form className="composer" onSubmit={submit}>
      <input
        value={question}
        onChange={(event) => setQuestion(event.target.value)}
        placeholder="Ask about NYC taxi trips"
        aria-label="Your question"
        maxLength={500}
        autoFocus
      />
      {busy ? (
        <button type="button" onClick={onStop} aria-label="Stop">
          <Square size={16} />
        </button>
      ) : (
        <button type="submit" disabled={!question.trim()} aria-label="Send">
          <ArrowUp size={18} />
        </button>
      )}
    </form>
  );
}
