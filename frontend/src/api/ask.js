// EventSource only supports GET, so we read the event stream from a normal fetch response.
export const askQuestion = async (question, { onEvent, signal }) => {
  const response = await fetch("/api/ask", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question }),
    signal,
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null);

    throw new Error(body?.message || "The server is not reachable right now. Please try again.");
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();

    if (done) break;
    buffer += value;

    // Events are separated by a blank line. The last piece may be incomplete, keep it.
    const events = buffer.split("\n\n");

    buffer = events.pop();

    for (const event of events) {
      const name = event.match(/^event: (.*)$/m)?.[1];
      const data = event.match(/^data: (.*)$/m)?.[1];

      if (name && data) onEvent(name, JSON.parse(data));
    }
  }
};

export const getStats = async () => {
  const response = await fetch("/api/stats");

  if (!response.ok) throw new Error("Stats are not available");

  return response.json();
};
