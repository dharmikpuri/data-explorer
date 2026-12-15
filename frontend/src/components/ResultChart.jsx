import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatCategory, formatTick, formatValue, toLabel } from "../lib/format";

const MAX_BARS = 31;
const BAR_ROW_PX = 30;

const axis = { tick: { fill: "var(--muted)", fontSize: 12 }, tickLine: false, axisLine: { stroke: "var(--line)" } };

function ChartTooltip({ active, payload, label, y }) {
  if (!active || !payload?.length) return null;

  return (
    <div className="chart-tooltip">
      <span>{formatCategory(label)}</span>
      <strong>{formatValue(payload[0].value)}</strong>
      <span>{toLabel(y)}</span>
    </div>
  );
}

// Long names (zones, boroughs) need horizontal bars, short ones (hours, days) fit under columns.
const hasLongNames = (rows, x) => rows.some((row) => formatCategory(row[x]).length > 6);

function OneChart({ type, rows, x, y }) {
  const tooltip = <Tooltip content={<ChartTooltip y={y} />} cursor={{ fill: "var(--hover)", stroke: "var(--line)" }} />;

  if (type === "line") {
    return (
      <ResponsiveContainer width="100%" height={240}>
        <LineChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis dataKey={x} tickFormatter={formatCategory} minTickGap={24} {...axis} />
          <YAxis tickFormatter={formatTick} width={52} {...axis} axisLine={false} />
          {tooltip}
          <Line
            dataKey={y}
            stroke="var(--series)"
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    );
  }

  if (hasLongNames(rows, x)) {
    return (
      <ResponsiveContainer width="100%" height={rows.length * BAR_ROW_PX + 30}>
        <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 24, bottom: 0, left: 0 }}>
          <CartesianGrid horizontal={false} stroke="var(--line)" />
          <XAxis type="number" tickFormatter={formatTick} {...axis} axisLine={false} />
          <YAxis type="category" dataKey={x} tickFormatter={formatCategory} width={170} interval={0} {...axis} />
          {tooltip}
          <Bar dataKey={y} fill="var(--series)" maxBarSize={20} radius={[0, 4, 4, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--line)" />
        <XAxis dataKey={x} tickFormatter={formatCategory} {...axis} />
        <YAxis tickFormatter={formatTick} width={52} {...axis} axisLine={false} />
        {tooltip}
        <Bar dataKey={y} fill="var(--series)" maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}

// Each measure gets its own chart. Miles and dollars on one axis would be misleading.
export default function ResultChart({ chart, rows }) {
  const shown = chart.type === "bar" ? rows.slice(0, MAX_BARS) : rows;

  return (
    <div className="charts">
      {chart.y.map((y) => (
        <figure key={y}>
          <figcaption>
            {toLabel(y)} by {toLabel(chart.x).toLowerCase()}
            {shown.length < rows.length && ` (first ${shown.length} of ${rows.length})`}
          </figcaption>
          <OneChart type={chart.type} rows={shown} x={chart.x} y={y} />
        </figure>
      ))}
    </div>
  );
}
