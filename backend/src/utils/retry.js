export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// 500 ms, 1 s, 2 s... plus a little randomness so parallel retries don't all hit at once.
export const backoffMs = (attempt, baseMs = 500) => baseMs * 2 ** attempt + Math.random() * 100;

export const withRetry = async (call, { attempts = 3, baseMs = 500, label = "call" } = {}) => {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await call();
    } catch (error) {
      if (attempt >= attempts - 1) throw error;

      const waitMs = Math.round(backoffMs(attempt, baseMs));

      console.warn(`${label} failed (${error.message}), retrying in ${waitMs} ms`);
      await sleep(waitMs);
    }
  }
};
