import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import {
  AlertCircle,
  Clock3,
  Columns3,
  Download,
  Loader2,
  Play,
  Rows3,
  Terminal
} from "lucide-react";

import { influxApi } from "../../services/tauri";
import type { Connection } from "../../services/tauri";
import { useSqlWorkbenchStore } from "../../stores/sqlWorkbench";
import { useSettingsStore } from "../../stores/settings";
import type { HeaderCase } from "../../stores/settings";
import { useI18n } from "../../i18n";
import type { TableInfo } from "../../types/explorer";
import AppSwitch from "../ui/AppSwitch";
import ExportModal from "../database/ExportModal";

interface Props {
  connection: Connection;
}

interface QueryResult {
  columns: string[];
  rows: Record<string, unknown>[];
  raw: string;
  query: string;
  durationMs: number;
}

interface Suggestion {
  value: string;
  kind: "keyword" | "table" | "column";
  detail?: string;
}

const SQL_KEYWORDS = [
  "SELECT",
  "FROM",
  "WHERE",
  "GROUP BY",
  "ORDER BY",
  "LIMIT",
  "OFFSET",
  "HAVING",
  "DISTINCT",
  "AS",
  "AND",
  "OR",
  "NOT",
  "IN",
  "LIKE",
  "BETWEEN",
  "IS NULL",
  "IS NOT NULL",
  "JOIN",
  "INNER JOIN",
  "LEFT JOIN",
  "RIGHT JOIN",
  "ON",
  "SHOW TABLES",
  "SHOW DATABASES",
  "COUNT(*)",
  "SUM(",
  "AVG(",
  "MIN(",
  "MAX(",
  "DESC",
  "ASC"
];

function parseJsonLines(raw: string): Record<string, unknown>[] {
  const trimmed = raw.trim();

  if (!trimmed) {
    return [];
  }

  try {
    const parsed: unknown = JSON.parse(trimmed);

    if (Array.isArray(parsed)) {
      return parsed.filter(
        (row): row is Record<string, unknown> =>
          Boolean(row) && typeof row === "object" && !Array.isArray(row)
      );
    }

    if (parsed && typeof parsed === "object") {
      return [parsed as Record<string, unknown>];
    }
  } catch {
    // Fall back to JSONL.
  }

  return trimmed
    .split("\n")
    .map(line => line.trim())
    .filter(Boolean)
    .flatMap(line => {
      try {
        const value: unknown = JSON.parse(line);

        return value && typeof value === "object" && !Array.isArray(value)
          ? [value as Record<string, unknown>]
          : [];
      } catch {
        return [];
      }
    });
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }

  if (typeof value === "string") {
    return value;
  }

  if (
    typeof value === "number" ||
    typeof value === "boolean" ||
    typeof value === "bigint"
  ) {
    return String(value);
  }

  return JSON.stringify(value);
}

// https://docs.influxdata.com/influxdb3/enterprise/query-data/sql/basic-query/
const DEFAULT_SQL = "SELECT *\nFROM information_schema.tables\n WHERE time >= now() - INTERVAL '1d'\nLIMIT 20;";

export default function SqlWorkbench({ connection }: Props) {
  const { t } = useI18n();
  const storedSql = useSqlWorkbenchStore(
    state => state.sqlByConnection[connection.id]
  );
  const storedDb = useSqlWorkbenchStore(
    state => state.dbByConnection[connection.id]
  );
  const storedTable = useSqlWorkbenchStore(
    state => state.tableByConnection[connection.id]
  );
  const showSystemTables = useSqlWorkbenchStore(state => state.showSystemTables);
  const setStoredSql = useSqlWorkbenchStore(state => state.setSql);
  const setStoredDb = useSqlWorkbenchStore(state => state.setDb);
  const setStoredTable = useSqlWorkbenchStore(state => state.setTable);
  const setShowSystemTables = useSqlWorkbenchStore(
    state => state.setShowSystemTables
  );
  const workbenchLayout = useSettingsStore(state => state.workbenchLayout);
  const setWorkbenchLayout = useSettingsStore(
    state => state.setWorkbenchLayout
  );
  const headerCase = useSettingsStore(state => state.headerCase);
  const setHeaderCase = useSettingsStore(state => state.setHeaderCase);

  const [databases, setDatabases] = useState<string[]>([]);
  const [selectedDb, setSelectedDbState] = useState(storedDb ?? "");
  const [allTables, setAllTables] = useState<TableInfo[]>([]);
  const [selectedTable, setSelectedTableState] = useState(storedTable ?? "");
  const [columnsByTable, setColumnsByTable] = useState<
    Record<string, string[]>
  >({});

  const [sql, setSqlState] = useState(storedSql ?? DEFAULT_SQL);

  function setSql(next: string) {
    setSqlState(next);
    setStoredSql(connection.id, next);
  }

  function setSelectedDb(next: string) {
    setSelectedDbState(next);
    setStoredDb(connection.id, next);
  }

  function setSelectedTable(next: string) {
    setSelectedTableState(next);
    setStoredTable(connection.id, next);
  }
  const [cursor, setCursor] = useState(0);
  const [selectedSuggestion, setSelectedSuggestion] = useState(0);

  const [loadingMeta, setLoadingMeta] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<QueryResult | null>(null);
  const [showExport, setShowExport] = useState(false);

  const editorRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    void loadDatabases();
  }, [connection.id, connection.url, connection.token]);

  // DatabaseExplorer can change the stored selection while this view is open.
  useEffect(() => {
    if (!storedDb) return;
    setSelectedDbState(previous => (previous === storedDb ? previous : storedDb));
  }, [storedDb]);

  useEffect(() => {
    if (!selectedDb) {
      setAllTables([]);
      setColumnsByTable({});
      return;
    }

    void loadMetadata(selectedDb);
  }, [selectedDb, connection.id, connection.url, connection.token]);

  async function loadDatabases() {
    setLoadingMeta(true);
    setError("");

    try {
      const names = await influxApi.databases(connection);
      const sorted = [...names].sort((a, b) => a.localeCompare(b));

      setDatabases(sorted);
      setSelectedDbState(previous => {
        const next =
          previous && sorted.includes(previous) ? previous : sorted[0] ?? "";
        setStoredDb(connection.id, next);
        return next;
      });
    } catch (e) {
      setError(String(e));
      setDatabases([]);
      setSelectedDb("");
      setAllTables([]);
    } finally {
      setLoadingMeta(false);
    }
  }

  async function loadMetadata(database: string) {
    setLoadingMeta(true);

    try {
      const tableInfos = await influxApi.tables(connection, database);
      setAllTables(tableInfos);

      const uniqueTableNames = Array.from(
        new Set(tableInfos.map(table => table.name))
      ).sort((a, b) => a.localeCompare(b));

      const columnEntries = await Promise.all(
        uniqueTableNames.map(async table => {
          try {
            const info = tableInfos.find(item => item.name === table);
            const columns = await influxApi.columns(
              connection,
              database,
              info?.schema ?? "iox",
              table
            );

            return [table, columns.map(column => column.name)] as const;
          } catch {
            return [table, []] as const;
          }
        })
      );

      setColumnsByTable(Object.fromEntries(columnEntries));
    } catch (e) {
      setError(String(e));
      setAllTables([]);
      setColumnsByTable({});
    } finally {
      setLoadingMeta(false);
    }
  }

  const visibleTables = useMemo(() => {
    const filtered = showSystemTables
      ? allTables
      : allTables.filter(table => table.schema === "iox");

    return Array.from(new Set(filtered.map(table => table.name))).sort((a, b) =>
      a.localeCompare(b)
    );
  }, [allTables, showSystemTables]);

  // The stored table is the source of truth so a table opened from
  // DatabaseExplorer is selected automatically. Keep it untouched while
  // the table metadata is still loading.
  useEffect(() => {
    if (visibleTables.length === 0) return;

    const next =
      storedTable && visibleTables.includes(storedTable)
        ? storedTable
        : visibleTables[0] ?? "";

    if (next !== selectedTable) {
      setSelectedTableState(next);
    }

    if (next !== storedTable) {
      setStoredTable(connection.id, next);
    }
  }, [visibleTables, storedTable, selectedTable, connection.id, setStoredTable]);

  const selectedColumns = useMemo(
    () => (selectedTable ? columnsByTable[selectedTable] ?? [] : []),
    [selectedTable, columnsByTable]
  );

  function fillEditor(nextSql: string) {
    setSql(nextSql);
    setError("");

    requestAnimationFrame(() => {
      const editor = editorRef.current;

      if (editor) {
        editor.focus();
        const end = nextSql.length;
        editor.setSelectionRange(end, end);
      }
    });
  }

  function insertSelectAll() {
    if (!selectedTable) return;
    fillEditor(`SELECT *\nFROM ${selectedTable}\nWHERE time >= now() - INTERVAL '1d'\nORDER BY time DESC\nLIMIT 100;`);
  }

  function insertSelectColumns() {
    if (!selectedTable) return;
    const columns = selectedColumns.length > 0 ? selectedColumns : ["col1", "col2", "col3"];
    const list = columns.join(",\n  ");
    fillEditor(`SELECT\n  ${list}\nFROM ${selectedTable}\nWHERE time >= now() - INTERVAL '1d'\nORDER BY time DESC\nLIMIT 100;`);
  }

    function insertSelectTimeBetween() {
        if (!selectedTable) return;
        fillEditor(`SELECT *\nFROM ${selectedTable}\nWHERE time <= now() - INTERVAL '1d' AND time >= now() - INTERVAL '2d'\nORDER BY time DESC\nLIMIT 100;`);
    }

  function insertWriteLp() {
    if (!selectedTable) return;
    const cols = selectedColumns.length > 0 ? selectedColumns : ["field1"];
    const tags = cols.slice(0, 1);
    const fields = cols.slice(1, 3);
    const tagPart = tags.map(t => `${t}=value`).join(",");
    const fieldPart = (fields.length > 0 ? fields : ["field1"]).map(f => `${f}=0`).join(",");
    // InfluxDB 3 Core line protocol: measurement,tag=value field=value [timestamp]
      fillEditor(`${selectedTable}${tagPart ? "," + tagPart : ""} ${fieldPart}`);

      // mesures,box_id=1,device_id=1,indicator_id=67,mesure_brut_id=36696,point_id=167,site_id=1 valeur1=65.5,valeur2=40.8420,valeur3=80.1020 1796134581
  }

  function insertDelete() {
    if (!selectedTable) return;
    // InfluxDB 3 Core uses HTTP DELETE on write_lp or SQL DELETE is unsupported via query_sql;
    // show the correct delete predicate template via SQL where supported, or advise API.
    fillEditor(`-- DELETE is not supported via SQL query_sql in InfluxDB 3 Core.\n-- Use: DELETE FROM ${selectedTable} WHERE ... (if supported by your version)\n-- Or use the HTTP API: DELETE /api/v3/configure/table?db=...&table=...\nDELETE FROM ${selectedTable} WHERE time < now() - INTERVAL '1 day';`);
  }

  function insertUpdate() {
    if (!selectedTable) return;
    fillEditor(`-- UPDATE/INSERT DML is not supported via SQL query_sql in InfluxDB 3 Core.\n-- To write data, use line protocol (POST /api/v3/write_lp):\n-- ${selectedTable},tag=value field=value\n-- Example:\n-- ${selectedTable},host=server1 value=42`);
  }

  const currentToken = useMemo(() => {
    const before = sql.slice(0, cursor);
    const match = /[A-Za-z0-9_.*]*$/.exec(before);
    return match?.[0] ?? "";
  }, [sql, cursor]);

  const suggestions = useMemo(() => {
    const token = currentToken.trim();
    const needle = token.toLowerCase();

    if (!needle) {
      return [];
    }

    const items: Suggestion[] = [];

    for (const keyword of SQL_KEYWORDS) {
      if (keyword.toLowerCase().startsWith(needle)) {
        items.push({ value: keyword, kind: "keyword" });
      }
    }

    for (const table of visibleTables) {
      if (table.toLowerCase().startsWith(needle)) {
        items.push({ value: table, kind: "table", detail: "table" });
      }
    }

    for (const [table, columns] of Object.entries(columnsByTable)) {
      for (const column of columns) {
        const qualified = `${table}.${column}`;

        if (
          column.toLowerCase().startsWith(needle) ||
          qualified.toLowerCase().startsWith(needle)
        ) {
          items.push({
            value: qualified,
            kind: "column",
            detail: "column"
          });
        }
      }
    }

    const deduped = new Map<string, Suggestion>();

    for (const item of items) {
      const key = `${item.kind}:${item.value.toLowerCase()}`;

      if (!deduped.has(key)) {
        deduped.set(key, item);
      }
    }

    return Array.from(deduped.values()).slice(0, 12);
  }, [currentToken, visibleTables, columnsByTable]);

  useEffect(() => {
    setSelectedSuggestion(0);
  }, [currentToken]);

  function applySuggestion(suggestion: Suggestion) {
    const before = sql.slice(0, cursor);
    const after = sql.slice(cursor);
    const tokenMatch = /[A-Za-z0-9_.*]*$/.exec(before);
    const token = tokenMatch?.[0] ?? "";
    const start = before.length - token.length;
    const next = `${sql.slice(0, start)}${suggestion.value}${after}`;
    const nextCursor = start + suggestion.value.length;

    setSql(next);
    setCursor(nextCursor);

    requestAnimationFrame(() => {
      const editor = editorRef.current;

      if (editor) {
        editor.focus();
        editor.setSelectionRange(nextCursor, nextCursor);
      }
    });
  }

  function isLineProtocol(text: string) {
    const trimmed = text.trim();
    if (!trimmed || trimmed.startsWith("--") || trimmed.startsWith("//")) return false;
    // Heuristic: line protocol has measurement+space+field, and not a typical SQL verb
    if (/^\s*(SELECT|SHOW|CREATE|ALTER|DROP|DELETE|INSERT|UPDATE|WITH)\b/i.test(trimmed)) {
      return false;
    }
    return /^[a-zA-Z0-9_.,=\\/"' -]+ [a-zA-Z0-9_]+=[^\s]+/.test(trimmed.split("\n")[0]);
  }

  async function runQuery() {
    if (!selectedDb) {
      setError(t("workbench.selectDb"));
      return;
    }

    const query = sql.trim();

    if (!query) {
      setError(t("workbench.emptyQuery"));
      return;
    }

    setRunning(true);
    setError("");

    const started = performance.now();

    try {
      if (isLineProtocol(query)) {
        const raw = await influxApi.writeLineProtocol(connection, selectedDb, query);
        setResult({
          columns: ["status"],
          rows: [{ status: raw || "Write successful" }],
          raw: raw || "Write successful",
          query,
          durationMs: performance.now() - started
        });
        return;
      }

      if (/^\s*(INSERT|UPDATE|DELETE|MERGE)\b/i.test(query)) {
        throw new Error(
          "InfluxDB 3 Core does not support SQL DML (INSERT/UPDATE/DELETE) via /api/v3/query_sql. " +
          "Use line protocol with POST /api/v3/write_lp instead (WRITE LP template button), " +
          "or check the Debug panel for request/response details."
        );
      }

      const raw = await influxApi.query(connection, selectedDb, query);
      const rows = parseJsonLines(raw);
      const columns = Array.from(
        new Set(rows.flatMap(row => Object.keys(row)))
      );

      setResult({
        columns,
        rows,
        raw,
        query,
        durationMs: performance.now() - started
      });
    } catch (e) {
      setError(String(e));
      setResult(null);
    } finally {
      setRunning(false);
    }
  }

  function onEditorKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (suggestions.length > 0) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setSelectedSuggestion(index => (index + 1) % suggestions.length);
        return;
      }

      if (event.key === "ArrowUp") {
        event.preventDefault();
        setSelectedSuggestion(index =>
          index <= 0 ? suggestions.length - 1 : index - 1
        );
        return;
      }

      if (event.key === "Tab" || event.key === "Enter") {
        if (!(event.key === "Enter" && (event.ctrlKey || event.metaKey))) {
          event.preventDefault();
          applySuggestion(suggestions[selectedSuggestion] ?? suggestions[0]);
          return;
        }
      }

      if (event.key === "Escape") {
        setSelectedSuggestion(0);
      }
    }

    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void runQuery();
    }
  }

  return (
    <section className="sql-workbench">
      <div className="explorer-toolbar">
        <div>
          <h2>{t("workbench.title")}</h2>
          <p>
            {connection.name} · {connection.url}
          </p>
        </div>

        <div className="workbench-controls">
          <div className="layout-controls" role="group" aria-label={t("workbench.layout")}>
            <button
              type="button"
              className={`layout-button ${workbenchLayout === "vertical" ? "active" : ""}`}
              onClick={() => setWorkbenchLayout("vertical")}
              title={t("workbench.layoutVertical")}
              aria-label={t("workbench.layoutVertical")}
              aria-pressed={workbenchLayout === "vertical"}
            >
              <Rows3 size={15} />
            </button>

            <button
              type="button"
              className={`layout-button ${workbenchLayout === "horizontal" ? "active" : ""}`}
              onClick={() => setWorkbenchLayout("horizontal")}
              title={t("workbench.layoutHorizontal")}
              aria-label={t("workbench.layoutHorizontal")}
              aria-pressed={workbenchLayout === "horizontal"}
            >
              <Columns3 size={15} />
            </button>
          </div>

          <select
            value={selectedDb}
            onChange={event => setSelectedDb(event.target.value)}
            disabled={loadingMeta || databases.length === 0}
          >
            {databases.length === 0 ? (
              <option value="">{t("workbench.noDb")}</option>
            ) : (
              databases.map(database => (
                <option key={database} value={database}>
                  {database}
                </option>
              ))
            )}
          </select>

          <button
            className="connect-button"
            onClick={() => void runQuery()}
            disabled={running || !selectedDb}
          >
            {running ? (
              <Loader2 size={15} className="spin" />
            ) : (
              <Play size={15} />
            )}
            {t("workbench.run")}
          </button>
        </div>
      </div>

      {error && (
        <div className="explorer-error">
          <AlertCircle size={17} />
          <span>{error}</span>
          <button onClick={() => setError("")}>{t("common.dismiss")}</button>
        </div>
      )}

      <div className={`workbench-grid layout-${workbenchLayout}`}>
        <div className="explorer-panel workbench-editor-panel">
          <div className="panel-title">
            <span>
              <Terminal size={15} />
              {t("workbench.query")}
            </span>
            <span className="panel-count">Ctrl+Enter</span>
          </div>

          <div className="sql-editor-wrap">
            <textarea
              ref={editorRef}
              className="sql-editor"
              value={sql}
              onChange={event => {
                setSql(event.target.value);
                setCursor(event.target.selectionStart ?? 0);
              }}
              onClick={event =>
                setCursor(event.currentTarget.selectionStart ?? 0)
              }
              onKeyUp={event =>
                setCursor(event.currentTarget.selectionStart ?? 0)
              }
              onKeyDown={onEditorKeyDown}
              spellCheck={false}
              placeholder="SELECT * FROM ..."
            />

            {suggestions.length > 0 && (
              <div className="sql-suggestions">
                {suggestions.map((suggestion, index) => (
                  <button
                    key={`${suggestion.kind}-${suggestion.value}`}
                    type="button"
                    className={
                      index === selectedSuggestion ? "active" : ""
                    }
                    onMouseDown={event => {
                      event.preventDefault();
                      applySuggestion(suggestion);
                    }}
                  >
                    <span>{suggestion.value}</span>
                    <small>{suggestion.detail ?? suggestion.kind}</small>
                  </button>
                ))}
              </div>
            )}
          </div>

          <p className="form-hint">
            {t("workbench.autocompleteHint")}
          </p>

          <div className="query-templates">
            <div className="query-templates-row">

                <label className="panel-toggle">
                    <AppSwitch
                        checked={showSystemTables}
                        onChange={setShowSystemTables}
                        aria-label="Show system tables"
                    />
                    System
                </label>

              <select
                value={selectedTable}
                onChange={event => setSelectedTable(event.target.value)}
                disabled={!selectedDb || visibleTables.length === 0}
                title="Table used by template buttons"
              >
                {visibleTables.length === 0 ? (
                  <option value="">{t("workbench.noTable")}</option>
                ) : (
                  visibleTables.map(table => (
                    <option key={table} value={table}>
                      {table}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="query-templates-divider" />

            <div className="query-templates-row">
              <button
                type="button"
                className="small-button"
                onClick={insertSelectAll}
                disabled={!selectedTable}
              >
                SELECT *
              </button>

              <button
                type="button"
                className="small-button"
                onClick={insertSelectColumns}
                disabled={!selectedTable}
              >
                SELECT cols
            </button>

            <button
            type="button"
            className="small-button"
            onClick={insertSelectTimeBetween}
            disabled={!selectedTable}
            >
                SELECT * Time BETWEEN
            </button>

              <button
                type="button"
                className="small-button"
                onClick={insertWriteLp}
                disabled={!selectedTable}
                title="InfluxDB 3 Core write (line protocol)"
              >
                INSERT - WRITE LP
              </button>

              <button
                type="button"
                className="small-button"
                onClick={insertUpdate}
                disabled={!selectedTable}
                title="Not supported via query_sql; shows guidance"
              >
                UPDATE
              </button>

              <button
                type="button"
                className="small-button"
                onClick={insertDelete}
                disabled={!selectedTable}
                title="Not supported via query_sql; shows guidance"
              >
                DELETE
              </button>
            </div>
          </div>
        </div>

        <div className="explorer-panel workbench-results-panel">
          <div className="panel-title">
            <span>{t("workbench.results")}</span>

            <div className="panel-title-actions">
              <button
                type="button"
                className="icon-button"
                onClick={() => setShowExport(true)}
                disabled={!result}
                title={t("export.resultButton")}
                aria-label={t("export.resultButton")}
              >
                <Download size={13} /> {t("export.exportResult")}
              </button>

              {result && (
                <span className="workbench-result-meta">
                  <Clock3 size={13} />
                  {result.durationMs.toFixed(0)} ms · {result.rows.length} rows
                </span>
              )}

              <select
                className="table-case-select"
                value={headerCase}
                onChange={event =>
                  setHeaderCase(event.target.value as HeaderCase)
                }
                title={t("workbench.headerCase")}
                aria-label={t("workbench.headerCase")}
              >
                <option value="uppercase">
                  {t("workbench.headerCaseUppercase")}
                </option>
                <option value="lowercase">
                  {t("workbench.headerCaseLowercase")}
                </option>
                <option value="default">
                  {t("workbench.headerCaseDefault")}
                </option>
              </select>
            </div>
          </div>

          {!result ? (
            <div className="explorer-empty">{t("workbench.runPrompt")}</div>
          ) : result.rows.length === 0 ? (
            <pre className="workbench-raw">
              {result.raw.trim() || t("workbench.success")}
            </pre>
          ) : (
            <div className="workbench-table-wrap">
              <table className={`workbench-table headers-${headerCase}`}>
                <thead>
                  <tr>
                    {result.columns.map(column => (
                      <th key={column}>{column}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((row, index) => (
                    <tr key={index}>
                      {result.columns.map(column => (
                        <td key={column}>{cellText(row[column])}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {showExport && result && selectedDb && (
        <ExportModal
          key={`${connection.id}-${selectedDb}-${result.query}`}
          connection={connection}
          source={{
            kind: "query",
            database: selectedDb,
            query: result.query,
            columns: result.columns,
            rows: result.rows,
            tableName: selectedTable || "query_result"
          }}
          onClose={() => setShowExport(false)}
        />
      )}
    </section>
  );
}
