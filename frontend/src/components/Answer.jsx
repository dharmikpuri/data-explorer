import { CircleAlert, LoaderCircle, RotateCcw, ShieldAlert } from "lucide-react";
import ResultChart from "./ResultChart";
import ResultTable from "./ResultTable";
import { formatValue, toLabel } from "../lib/format";

export default function Answer({ message, onRetry, busy }) {
  const { status, text, sql, result, error, done } = message;
  const hasRows = result?.rows.length > 0;
  const isSingleValue = result?.rows.length === 1 && result.columns.length === 1;
  const blocked = error?.code === "UNSAFE_QUERY";

  return (
    <article className="answer" aria-busy={!done}>
      {text && <p className="answer-text">{text}</p>}

      {!done && (
        <p className="status" role="status">
          <LoaderCircle size={16} className="spin" /> {status}…
        </p>
      )}

      {error && (
        <div className={`notice${blocked ? " notice-blocked" : ""}`} role="alert">
          {blocked ? <ShieldAlert size={18} /> : <CircleAlert size={18} />}
          <p>{error.message}</p>
          {!blocked && (
            <button type="button" onClick={onRetry} disabled={busy}>
              <RotateCcw size={14} /> Try again
            </button>
          )}
        </div>
      )}

      {hasRows && (
        <>
          <h2>{result.title}</h2>
          {isSingleValue ? (
            <p className="single-value">
              <strong>{formatValue(result.rows[0][result.columns[0]])}</strong>
              {toLabel(result.columns[0])}
            </p>
          ) : (
            <>
              {result.chart && <ResultChart chart={result.chart} rows={result.rows} />}
              <details open={!result.chart}>
                <summary>
                  Table ({result.rows.length} {result.rows.length === 1 ? "row" : "rows"}
                  {result.truncated && ", limit reached"})
                </summary>
                <ResultTable columns={result.columns} rows={result.rows} />
              </details>
            </>
          )}
        </>
      )}

      {sql && (
        <details open={blocked}>
          <summary>
            SQL query
            {result && ` (${formatValue(result.elapsedMs)} ms, ${formatValue(result.rowsRead)} rows read)`}
          </summary>
          <pre>{sql}</pre>
        </details>
      )}
    </article>
  );
}
