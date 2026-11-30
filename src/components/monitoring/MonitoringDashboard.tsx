import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  Activity,
  AlertCircle,
  Box,
  Database,
  Loader2,
  RefreshCw,
  Server,
  Table2
} from "lucide-react";

import { influxApi } from "../../services/tauri";
import type { Connection } from "../../services/tauri";
import type { ServerInfo, SystemQueryRow } from "../../types/monitoring";

interface Props {
  connection: Connection;
}

type JsonRow = Record<string, unknown>;

function parseJsonLines(raw: string): JsonRow[] {
  return raw
    .split("\n")
    .map(line => line.trim())
    .filter(Boolean)
    .flatMap(line => {
      try {
        const value: unknown = JSON.parse(line);
        return value && typeof value === "object" && !Array.isArray(value)
          ? [value as JsonRow]
          : [];
      } catch {
        return [];
      }
    });
}

function text(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }

  return value === null || value === undefined ? "" : String(value);
}

function number(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function bool(value: unknown): boolean {
  return value === true || value === "true" || value === 1;
}

// InfluxDB reports durations as ISO-8601 strings, for example PT0.033115S.
function durationSeconds(value: string): number {
  if (!value || value === "P0D") {
    return 0;
  }

  const match = /^PT(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(value);

  if (!match) {
    return 0;
  }

  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2] ?? 0);
  const seconds = Number(match[3] ?? 0);

  return hours * 3600 + minutes * 60 + seconds;
}

function formatDuration(value: string): string {
  const seconds = durationSeconds(value);

  if (seconds >= 1) {
    return `${seconds.toFixed(2)} s`;
  }

  return `${(seconds * 1000).toFixed(1)} ms`;
}

interface MetricCardProps {
  icon: ReactNode;
  label: string;
  value: string;
  hint?: string;
  tone?: "ok" | "warn";
}

function MetricCard({
  icon,
  label,
  value,
  hint,
  tone
}: MetricCardProps) {
  return (
    <div className="monitor-card">
      <span className={tone === "warn" ? "monitor-icon warn" : "monitor-icon"}>
        {icon}
      </span>
      <span className="monitor-label">{label}</span>
      <strong className="monitor-value">{value}</strong>
      {hint && <span className="monitor-hint">{hint}</span>}
    </div>
  );
}

export default function MonitoringDashboard({ connection }: Props) {
  const [serverInfo, setServerInfo] = useState<ServerInfo | null>(null);
  const [healthy, setHealthy] = useState<boolean | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [databases, setDatabases] = useState<string[]>([]);
  const [selectedDb, setSelectedDb] = useState("");
  const [metricsText, setMetricsText] = useState("");
  const [metricsFilter, setMetricsFilter] = useState("");

  const [tableCounts, setTableCounts] = useState({ iox: 0, system: 0 });
  const [columnCount, setColumnCount] = useState<number | null>(null);
  const [parquetCount, setParquetCount] = useState<number | null>(null);
  const [queryTotals, setQueryTotals] = useState({
    total: 0,
    failed: 0,
    running: 0
  });
  const [queries, setQueries] = useState<SystemQueryRow[]>([]);

  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [refreshMs, setRefreshMs] = useState(0);

  const dbRef = useRef("");

  async function load() {
    setLoading(true);

    const problems: string[] = [];
    const started = performance.now();

    try {
      const [infoResult, healthResult, dbResult, metricsResult] =
        await Promise.allSettled([
          influxApi.serverInfo(connection),
          influxApi.test(connection),
          influxApi.databases(connection),
          influxApi.metrics(connection)
        ]);

      if (infoResult.status === "fulfilled") {
        setServerInfo(infoResult.value);
      } else {
        problems.push(`Server info: ${String(infoResult.reason)}`);
      }

      setHealthy(healthResult.status === "fulfilled");

      if (healthResult.status === "rejected") {
        problems.push(`Health: ${String(healthResult.reason)}`);
      }

      let available: string[] = [];

      if (dbResult.status === "fulfilled") {
        available = [...dbResult.value].sort((a, b) => a.localeCompare(b));
        setDatabases(available);
      } else {
        problems.push(`Databases: ${String(dbResult.reason)}`);
      }

      if (metricsResult.status === "fulfilled") {
        setMetricsText(metricsResult.value);
      } else {
        problems.push(`Metrics: ${String(metricsResult.reason)}`);
      }

      const database =
        dbRef.current && available.includes(dbRef.current)
          ? dbRef.current
          : available[0] ?? "";

      dbRef.current = database;
      setSelectedDb(database);

      if (!database) {
        setTableCounts({ iox: 0, system: 0 });
        setColumnCount(null);
        setParquetCount(null);
        setQueryTotals({ total: 0, failed: 0, running: 0 });
        setQueries([]);
        return;
      }

      const [tablesResult, columnsResult, parquetResult, queriesResult, totalsResult] =
        await Promise.allSettled([
          influxApi.query(connection, database, "SHOW TABLES"),
          influxApi.query(
            connection,
            database,
            "SELECT table_schema, COUNT(*) AS column_count \
             FROM information_schema.columns GROUP BY table_schema"
          ),
          influxApi.query(
            connection,
            database,
            "SELECT COUNT(*) AS total FROM system.parquet_files"
          ),
          influxApi.query(
            connection,
            database,
            "SELECT * FROM system.queries ORDER BY issue_time DESC LIMIT 20"
          ),
          influxApi.query(
            connection,
            database,
            "SELECT COUNT(*) AS total, \
             SUM(CASE WHEN success THEN 1 ELSE 0 END) AS successful, \
             SUM(CASE WHEN running THEN 1 ELSE 0 END) AS running \
             FROM system.queries"
          )
        ]);

      if (tablesResult.status === "fulfilled") {
        const rows = parseJsonLines(tablesResult.value);
        const iox = rows.filter(
          row => text(row.table_schema) === "iox"
        ).length;
        const system = rows.filter(
          row => text(row.table_schema) === "system"
        ).length;

        setTableCounts({ iox, system });
      } else {
        problems.push(`Tables: ${String(tablesResult.reason)}`);
      }

      if (columnsResult.status === "fulfilled") {
        const rows = parseJsonLines(columnsResult.value);
        setColumnCount(
          rows.reduce((sum, row) => sum + number(row.column_count), 0)
        );
      } else {
        problems.push(`Columns: ${String(columnsResult.reason)}`);
      }

      if (parquetResult.status === "fulfilled") {
        const rows = parseJsonLines(parquetResult.value);
        setParquetCount(rows.length > 0 ? number(rows[0].total) : 0);
      } else {
        problems.push(`Parquet files: ${String(parquetResult.reason)}`);
      }

      if (queriesResult.status === "fulfilled") {
        setQueries(
          parseJsonLines(queriesResult.value).map(row => ({
            id: text(row.id),
            phase: text(row.phase),
            issue_time: text(row.issue_time),
            query_type: text(row.query_type),
            query_text: text(row.query_text),
            end2end_duration: text(row.end2end_duration),
            max_memory: number(row.max_memory),
            success: bool(row.success),
            running: bool(row.running),
            cancelled: bool(row.cancelled)
          }))
        );
      } else {
        problems.push(`Query history: ${String(queriesResult.reason)}`);
      }

      if (totalsResult.status === "fulfilled") {
        const rows = parseJsonLines(totalsResult.value);
        const total = rows.length > 0 ? number(rows[0].total) : 0;
        const successful = rows.length > 0 ? number(rows[0].successful) : 0;
        const running = rows.length > 0 ? number(rows[0].running) : 0;

        setQueryTotals({
          total,
          failed: Math.max(0, total - successful),
          running
        });
      } else {
        problems.push(`Query totals: ${String(totalsResult.reason)}`);
      }
    } catch (e) {
      problems.push(String(e));
    } finally {
      setLatencyMs(performance.now() - started);
      setErrors(problems);
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [connection.id, connection.url, connection.token]);

  useEffect(() => {
    if (!refreshMs) {
      return;
    }

    const timer = window.setInterval(() => void load(), refreshMs);

    return () => window.clearInterval(timer);
  }, [refreshMs, connection.id, connection.url, connection.token]);

  const filteredMetrics = useMemo(() => {
    const needle = metricsFilter.trim().toLowerCase();
    const lines = metricsText.split("\n");

    return lines
      .filter(line => !needle || line.toLowerCase().includes(needle))
      .slice(0, 300)
      .join("\n");
  }, [metricsText, metricsFilter]);

  function changeDatabase(database: string) {
    dbRef.current = database;
    setSelectedDb(database);
    void load();
  }

  const successRate =
    queryTotals.total > 0
      ? (((queryTotals.total - queryTotals.failed) / queryTotals.total) * 100).toFixed(1)
      : "—";

  return (
    <section className="monitoring">
      <div className="explorer-toolbar">
        <div>
          <h2>Server Monitoring</h2>
          <p>
            {connection.name} · {connection.url}
          </p>
        </div>

        <div className="monitor-controls">
          <select
            value={selectedDb}
            onChange={event => changeDatabase(event.target.value)}
            disabled={loading || databases.length === 0}
            title="Database used for system table queries"
          >
            {databases.length === 0 ? (
              <option value="">No database</option>
            ) : (
              databases.map(database => (
                <option key={database} value={database}>
                  {database}
                </option>
              ))
            )}
          </select>

          <select
            value={refreshMs}
            onChange={event => setRefreshMs(Number(event.target.value))}
            title="Auto refresh"
          >
            <option value={0}>Manual</option>
            <option value={5000}>Every 5 s</option>
            <option value={15000}>Every 15 s</option>
            <option value={30000}>Every 30 s</option>
          </select>

          <button
            className="secondary-button"
            onClick={() => void load()}
            disabled={loading}
          >
            <RefreshCw
              size={15}
              className={loading ? "spin" : ""}
            />
            Refresh
          </button>
        </div>
      </div>

      {errors.length > 0 && (
        <div className="explorer-error">
          <AlertCircle size={17} />
          <span>{errors.join(" · ")}</span>
          <button onClick={() => setErrors([])}>Dismiss</button>
        </div>
      )}

      <div className="monitor-cards">
        <MetricCard
          icon={<Activity size={19} />}
          label="Health"
          value={healthy === null ? "—" : healthy ? "Healthy" : "Unavailable"}
          hint={healthy === false ? "Check connection or token" : "GET /health + authenticated query"}
          tone={healthy === false ? "warn" : "ok"}
        />
        <MetricCard
          icon={<Server size={19} />}
          label="Version"
          value={serverInfo?.version || "—"}
          hint={serverInfo?.product_name || "GET /ping"}
        />
        <MetricCard
          icon={<RefreshCw size={19} />}
          label="Round-trip"
          value={latencyMs === null ? "—" : `${latencyMs.toFixed(0)} ms`}
          hint="Full monitoring refresh"
        />
        <MetricCard
          icon={<Database size={19} />}
          label="Databases"
          value={String(databases.length)}
          hint={selectedDb ? `System data from ${selectedDb}` : "No database selected"}
        />
      </div>

      <div className="monitor-cards secondary">
        <MetricCard
          icon={<Table2 size={18} />}
          label="User tables"
          value={String(tableCounts.iox)}
          hint="Schema: iox"
        />
        <MetricCard
          icon={<Table2 size={18} />}
          label="System tables"
          value={String(tableCounts.system)}
          hint="Schema: system"
        />
        <MetricCard
          icon={<Box size={18} />}
          label="Columns"
          value={columnCount === null ? "—" : String(columnCount)}
          hint="information_schema.columns"
        />
        <MetricCard
          icon={<Box size={18} />}
          label="Parquet files"
          value={parquetCount === null ? "—" : String(parquetCount)}
          hint="system.parquet_files"
        />
        <MetricCard
          icon={<Activity size={18} />}
          label="Queries"
          value={String(queryTotals.total)}
          hint={`${queryTotals.failed} failed · ${queryTotals.running} running`}
          tone={queryTotals.failed > 0 ? "warn" : "ok"}
        />
        <MetricCard
          icon={<Activity size={18} />}
          label="Success rate"
          value={successRate === "—" ? "—" : `${successRate} %`}
          hint="system.queries"
        />
      </div>

      <div className="monitor-panels">
        <div className="explorer-panel monitor-queries">
          <div className="panel-title">
            <span>Recent queries</span>
            <span className="panel-count">{queries.length}</span>
          </div>

          {queries.length === 0 ? (
            <div className="explorer-empty">No query activity recorded.</div>
          ) : (
            <div className="monitor-table-wrap">
              <table className="monitor-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Query</th>
                    <th>Phase</th>
                    <th>Duration</th>
                  </tr>
                </thead>
                <tbody>
                  {queries.map((query, index) => (
                    <tr key={query.id || index}>
                      <td>{query.issue_time.replace("T", " ")}</td>
                      <td className="monitor-query-text">
                        <span title={query.query_text}>
                          {query.query_text || query.query_type}
                        </span>
                      </td>
                      <td>
                        <span
                          className={`monitor-phase ${
                            query.success ? "ok" : "failed"
                          }`}
                        >
                          {query.phase || (query.success ? "success" : "failed")}
                        </span>
                      </td>
                      <td>{formatDuration(query.end2end_duration)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="explorer-panel monitor-metrics">
          <div className="panel-title">
            <span>Prometheus metrics</span>
            <span className="panel-count">/metrics</span>
          </div>

          <input
            value={metricsFilter}
            onChange={event => setMetricsFilter(event.target.value)}
            placeholder="Filter metrics (e.g. http, query, write)"
          />

          {filteredMetrics.trim() ? (
            <pre>{filteredMetrics}</pre>
          ) : (
            <div className="explorer-empty">No metrics to display.</div>
          )}

          {loading && (
            <p className="monitor-loading">
              <Loader2 size={13} className="spin" />
              Refreshing...
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
