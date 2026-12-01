import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import {
  AlertCircle,
  Clock3,
  Loader2,
  Play,
  Terminal
} from "lucide-react";

import { influxApi } from "../../services/tauri";
import type { Connection } from "../../services/tauri";
import { useSqlWorkbenchStore } from "../../stores/sqlWorkbench";
import { useI18n } from "../../i18n";

interface Props {
  connection: Connection;
}

interface QueryResult {
  columns: string[];
  rows: Record<string, unknown>[];
  raw: string;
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

const DEFAULT_SQL = "SELECT *\nFROM information_schema.tables\nLIMIT 20;";

export default function SqlWorkbench({ connection }: Props) {
  const { t } = useI18n();
  const storedSql = useSqlWorkbenchStore(
    state => state.sqlByConnection[connection.id]
  );
  const storedDb = useSqlWorkbenchStore(
    state => state.dbByConnection[connection.id]
  );
  const setStoredSql = useSqlWorkbenchStore(state => state.setSql);
  const setStoredDb = useSqlWorkbenchStore(state => state.setDb);

  const [databases, setDatabases] = useState<string[]>([]);
  const [selectedDb, setSelectedDbState] = useState(storedDb ?? "");
  const [tables, setTables] = useState<string[]>([]);
  const [selectedTable, setSelectedTable] = useState("");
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
  const [cursor, setCursor] = useState(0);
  const [selectedSuggestion, setSelectedSuggestion] = useState(0);

  const [loadingMeta, setLoadingMeta] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<QueryResult | null>(null);

  const editorRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    void loadDatabases();
  }, [connection.id, connection.url, connection.token]);

  useEffect(() => {
    if (!selectedDb) {
      setTables([]);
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
    } finally {
      setLoadingMeta(false);
    }
  }

  async function loadMetadata(database: string) {
    setLoadingMeta(true);

    try {
      const tableInfos = await influxApi.tables(connection, database);
      const tableNames = tableInfos.map(table => table.name);
      const uniqueTables = Array.from(new Set(tableNames)).sort((a, b) =>
        a.localeCompare(b)
      );

      setTables(uniqueTables);
      setSelectedTable(previous =>
        previous && uniqueTables.includes(previous)
          ? previous
          : uniqueTables[0] ?? ""
      );

      const columnEntries = await Promise.all(
        uniqueTables.map(async table => {
          try {
            const columns = await influxApi.columns(
              connection,
              database,
              "iox",
              table
            );

            return [
              table,
              columns.map(column => column.name)
            ] as const;
          } catch {
            return [table, []] as const;
          }
        })
      );

      setColumnsByTable(Object.fromEntries(columnEntries));
    } catch (e) {
      setError(String(e));
      setTables([]);
      setSelectedTable("");
      setColumnsByTable({});
    } finally {
      setLoadingMeta(false);
    }
  }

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
    fillEditor(`SELECT *\nFROM ${selectedTable}\nLIMIT 100;`);
  }

  function insertSelectColumns() {
    if (!selectedTable) return;
    const columns = selectedColumns.length > 0 ? selectedColumns : ["col1", "col2", "col3"];
    const list = columns.join(",\n  ");
    fillEditor(`SELECT\n  ${list}\nFROM ${selectedTable}\nLIMIT 100;`);
  }

  function insertInsertInto() {
    if (!selectedTable) return;
    const columns = selectedColumns.length > 0 ? selectedColumns : ["col1", "col2"];
    const values = columns.map(() => "?").join(", ");
    fillEditor(`INSERT INTO ${selectedTable} (${columns.join(", ")})\nVALUES (${values});`);
  }

  function insertDelete() {
    if (!selectedTable) return;
    fillEditor(`DELETE FROM ${selectedTable}\nWHERE time = ?;`);
  }

  function insertUpdate() {
    if (!selectedTable) return;
    const columns = selectedColumns.length > 0 ? selectedColumns : ["col1"];
    const assignments = columns
      .filter(column => column !== "time")
      .slice(0, 3)
      .map(column => `${column} = ?`);

    const setClause =
      assignments.length > 0 ? assignments.join(",\n  ") : "col1 = ?";

    fillEditor(
      `UPDATE ${selectedTable}\nSET ${setClause}\nWHERE time = ?;`
    );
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

    for (const table of tables) {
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
  }, [currentToken, tables, columnsByTable]);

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
      const raw = await influxApi.query(connection, selectedDb, query);
      const rows = parseJsonLines(raw);
      const columns = Array.from(
        new Set(rows.flatMap(row => Object.keys(row)))
      );

      setResult({
        columns,
        rows,
        raw,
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

      <div className="workbench-grid">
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
            <select
              value={selectedTable}
              onChange={event => setSelectedTable(event.target.value)}
              disabled={!selectedDb || tables.length === 0}
              title="Table used by template buttons"
            >
              {tables.length === 0 ? (
                <option value="">{t("workbench.noTable")}</option>
              ) : (
                tables.map(table => (
                  <option key={table} value={table}>
                    {table}
                  </option>
                ))
              )}
            </select>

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
              onClick={insertInsertInto}
              disabled={!selectedTable}
            >
              INSERT
            </button>

            <button
              type="button"
              className="small-button"
              onClick={insertUpdate}
              disabled={!selectedTable}
            >
              UPDATE
            </button>

            <button
              type="button"
              className="small-button"
              onClick={insertDelete}
              disabled={!selectedTable}
            >
              DELETE
            </button>
          </div>
        </div>

        <div className="explorer-panel workbench-results-panel">
          <div className="panel-title">
            <span>{t("workbench.results")}</span>
            {result && (
              <span className="workbench-result-meta">
                <Clock3 size={13} />
                {result.durationMs.toFixed(0)} ms · {result.rows.length} rows
              </span>
            )}
          </div>

          {!result ? (
            <div className="explorer-empty">{t("workbench.runPrompt")}</div>
          ) : result.rows.length === 0 ? (
            <pre className="workbench-raw">
              {result.raw.trim() || t("workbench.success")}
            </pre>
          ) : (
            <div className="workbench-table-wrap">
              <table className="workbench-table">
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
    </section>
  );
}
