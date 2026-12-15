const ALLOWED_TABLES = ["trips", "zones"];
const MAX_SQL_LENGTH = 4000;

const FORBIDDEN =
  /\b(insert|update|delete|drop|alter|create|truncate|rename|attach|detach|grant|revoke|optimize|kill|system|information_schema|settings|outfile)\b/i;

const unsafe = (reason) => ({ ok: false, unsafe: true, reason });
// Not dangerous, just not something we run. The model gets one chance to fix these.
const invalid = (reason) => ({ ok: false, unsafe: false, reason });

// 'text' -> '' so words inside strings can't trip the checks (or hide from them), and
// "trips" / `trips` -> trips so quoting a table name doesn't get around the allowlist.
const simplify = (sql) =>
  sql.replace(/'(?:[^'\\]|\\.|'')*'|"([^"]*)"|`([^`]*)`/gs, (match, double, back) => {
    if (match[0] === "'") return "''";
    const name = double ?? back;

    return /^[\w.]+$/.test(name) ? name : "quoted_name";
  });

// First safety layer: checks the SQL text before it goes to the database. The second layer is
// the llm_reader database user, which can only read a few columns within fixed limits.
export const checkSql = (input) => {
  const sql = String(input ?? "").trim().replace(/;\s*$/, "");

  if (!sql) return invalid("The query is empty.");
  if (sql.length > MAX_SQL_LENGTH) return invalid("The query is too long.");

  const text = simplify(sql);
  const firstWord = text.match(/^\(*\s*(\w+)/)?.[1]?.toUpperCase() ?? "";

  if (firstWord !== "SELECT" && firstWord !== "WITH") {
    return unsafe(`Only SELECT queries are allowed, this one starts with ${firstWord || "something else"}.`);
  }

  if (text.includes(";")) return unsafe("Only one query at a time is allowed.");

  const forbidden = text.match(FORBIDDEN)?.[1];

  if (forbidden) return unsafe(`${forbidden.toUpperCase()} is not allowed in a query.`);

  if (/--|\/\*|#|\$/.test(text)) return invalid("Comments are not allowed in a query.");
  if (/\bformat\s+\w+\s*$/i.test(text)) return invalid("FORMAT is not allowed in a query.");

  const tables = new Set(ALLOWED_TABLES);

  // WITH daily AS (...) SELECT ... FROM daily
  for (const [, name] of text.matchAll(/\b(\w+)\s+as\s*\(/gi)) tables.add(name.toLowerCase());

  for (const [, name, call] of text.matchAll(/\b(?:from|join)\s+([\w.]+)(\s*\()?/gi)) {
    const table = name.toLowerCase().replace(/^taxi\./, "");

    if (call) return unsafe(`Table function ${name}() is not allowed.`);
    if (!tables.has(table)) return invalid(`Table ${name} is not available, only ${ALLOWED_TABLES.join(" and ")}.`);
  }

  if (/\b(?:from|join)\s+[\w.]+(?:\s+(?:as\s+)?\w+)?\s*,/i.test(text)) {
    return invalid("Use JOIN instead of listing tables with commas.");
  }

  return { ok: true, sql };
};
