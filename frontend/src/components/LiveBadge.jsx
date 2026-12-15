import { useEffect, useState } from "react";
import { getStats } from "../api/ask";
import { formatValue } from "../lib/format";

const POLL_MS = 5000;
const LIVE_WITHIN_SECONDS = 15;

export default function LiveBadge() {
  const [stats, setStats] = useState(null);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let timer;
    let stopped = false;

    const load = async () => {
      try {
        const next = await getStats();

        if (stopped) return;
        setStats(next);
        setOffline(false);
      } catch {
        if (stopped) return;
        setOffline(true);
      }
      timer = setTimeout(load, POLL_MS);
    };

    load();

    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);

  if (offline) return <p className="badge">Database not reachable</p>;
  if (!stats) return <p className="badge">Connecting…</p>;
  if (stats.trips === 0) return <p className="badge">Loading the first trips…</p>;

  const live = stats.streamed > 0 && stats.seconds_since_insert <= LIVE_WITHIN_SECONDS;

  return (
    <p className={`badge${live ? " badge-live" : ""}`}>
      {live ? "Live" : "Stream idle"}: {formatValue(stats.trips)} trips, {formatValue(stats.streamed)} from the stream
    </p>
  );
}
