import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatCategory, formatTick, formatValue, toLabel } from "../lib/format";

const MAX_BARS = 31;
const BAR_ROW_PX = 38; // enough for a zone name on three lines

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
        <AreaChart data={rows} margin={{ top: 8, right: 20, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis dataKey={x} tickFormatter={formatCategory} minTickGap={24} {...axis} />
          <YAxis tickFormatter={formatTick} width={52} {...axis} axisLine={false} />
          {tooltip}
          <Area
            dataKey={y}
            stroke="var(--series)"
            fill="var(--series)"
            fillOpacity={0.1}
            strokeWidth={2}
            activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    );
  }

  if (hasLongNames(rows, x)) {
    return (
      <ResponsiveContainer width="100%" height={rows.length * BAR_ROW_PX}>
        <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 56, bottom: 0, left: 0 }}>
          <XAxis type="number" domain={[(min) => Math.min(0, min), "dataMax"]} hide />
          <YAxis type="category" dataKey={x} tickFormatter={formatCategory} width={150} interval={0} {...axis} />
          {tooltip}
          <Bar dataKey={y} fill="var(--series)" maxBarSize={20} radius={[0, 4, 4, 0]} isAnimationActive={false}>
            <LabelList dataKey={y} position="right" formatter={formatTick} fill="var(--text)" fontSize={12} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--line)" />
        <XAxis dataKey={x} tickFormatter={formatCategory} interval="equidistantPreserveStart" {...axis} />
        <YAxis tickFormatter={formatTick} width={52} {...axis} axisLine={false} />
        {tooltip}
        <Bar dataKey={y} fill="var(--series)" maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}

// Each measure gets its own chart. Miles and dollars on one axis would be misleading.
export default function ResultChart({ chart, rows }) {
  const sideBySide = chart.y.length > 1 && (chart.type === "line" || !hasLongNames(rows, chart.x));
  const shown = chart.type === "bar" ? rows.slice(0, MAX_BARS) : rows;

  return (
    <div className={`charts${sideBySide ? " charts-pair" : ""}`}>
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
