import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Download, Loader2, X } from "lucide-react";
import { save } from "@tauri-apps/plugin-dialog";

import { influxApi } from "../../services/tauri";
import type {
  Connection,
  CsvDelimiter,
  ExportFormat,
  ExportResult,
  SqlDialect,
  SqlStatement
} from "../../services/tauri";
import type { ServerInfo } from "../../types/monitoring";
import { useI18n } from "../../i18n";
import type { TableInfo } from "../../types/explorer";

export type ExportSource =
  | { kind: "table"; database: string; table: TableInfo }
  | {
      kind: "query";
      database: string;
      query: string;
      columns: string[];
      rows: Record<string, unknown>[];
      tableName?: string;
    };

interface Props {
  connection: Connection;
  source: ExportSource;
  onClose: () => void;
}

const FORMATS: ExportFormat[] = ["csv", "tsv", "json", "jsonl", "sql"];
const DEFAULT_LIMIT = "1000";
const MAX_LIMIT = 100_000;
const DEFAULT_CSV_DELIMITER: CsvDelimiter = /windows/i.test(navigator.userAgent)
  ? ";"
  : ",";

export default function ExportModal({ connection, source, onClose }: Props) {
  const { t } = useI18n();

  const isQuery = source.kind === "query";
  const table = source.kind === "table" ? source.table : null;
  const tableSchema = table?.schema ?? "";
  const tableName = table?.name ?? "";

  const [format, setFormat] = useState<ExportFormat>("csv");
  const [columns, setColumns] = useState<string[]>(
    isQuery ? source.columns : []
  );
  const [useAllColumns, setUseAllColumns] = useState(true);
  const [selectedColumns, setSelectedColumns] = useState<string[]>([]);
  const [loadingColumns, setLoadingColumns] = useState(!isQuery);
  const [predicate, setPredicate] = useState("");
  const [limit, setLimit] = useState(
    isQuery ? String(source.rows.length || 1) : DEFAULT_LIMIT
  );
  const [includeHeader, setIncludeHeader] = useState(true);
  const [csvDelimiter, setCsvDelimiter] =
    useState<CsvDelimiter>(DEFAULT_CSV_DELIMITER);
  const [columnTypes, setColumnTypes] = useState<Record<string, string>>({});
  const [sqlStatement, setSqlStatement] = useState<SqlStatement>("insert");
  const [sqlDialect, setSqlDialect] = useState<SqlDialect>("postgres");
  const [sqlKeyColumn, setSqlKeyColumn] = useState("");
  const [serverInfo, setServerInfo] = useState<ServerInfo | null>(null);
  const [path, setPath] = useState("");

  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<ExportResult | null>(null);

  useEffect(() => {
    let cancelled = false;

    influxApi
      .serverInfo(connection)
      .then(info => {
        if (!cancelled) {
          setServerInfo(info);
        }
      })
      .catch(() => {
        // Server details are optional in the export header.
      });

    return () => {
      cancelled = true;
    };
  }, [connection.id, connection.url, connection.token]);

  useEffect(() => {
    if (source.kind !== "table") {
      return;
    }

    let cancelled = false;

    influxApi
      .columns(connection, source.database, source.table.schema, source.table.name)
      .then(result => {
        if (!cancelled) {
          setColumns(result.map(column => column.name));
          setColumnTypes(
            Object.fromEntries(result.map(column => [column.name, column.data_type]))
          );
        }
      })
      .catch(e => {
        if (!cancelled) {
          setError(`Could not load columns: ${String(e)}`);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingColumns(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    connection.id,
    connection.url,
    connection.token,
    source.database,
    tableSchema,
    tableName
  ]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !exporting) {
        onClose();
      }
    }

    window.addEventListener("keydown", onKeyDown);

    return () => window.removeEventListener("keydown", onKeyDown);
  }, [exporting, onClose]);

  const needsSqlKey =
    sqlStatement === "update" ||
    (sqlStatement === "replace" && sqlDialect === "postgres");

  useEffect(() => {
    if (!needsSqlKey || sqlKeyColumn) {
      return;
    }

    setSqlKeyColumn(columns.includes("time") ? "time" : (columns[0] ?? ""));
  }, [columns, needsSqlKey, sqlKeyColumn]);

  const effectiveColumns = useAllColumns ? columns : selectedColumns;
  const sourceLabel = `${source.database} · ${
    table ? table.name : t("export.querySource")
  }`;

  function toggleColumn(name: string) {
    const next = effectiveColumns.includes(name)
      ? effectiveColumns.filter(column => column !== name)
      : [...effectiveColumns, name];

    const allSelected =
      next.length === columns.length &&
      columns.every(column => next.includes(column));

    setUseAllColumns(allSelected);
    setSelectedColumns(allSelected ? [] : next);
  }

  async function browse() {
    setError("");

    try {
      const chosen = await save({
        title: t("export.browseTitle"),
        defaultPath: `${tableName || "query_result"}.${format}`,
        filters: [{ name: format.toUpperCase(), extensions: [format] }]
      });

      if (chosen) {
        setPath(chosen);
      }
    } catch (e) {
      setError(`Could not open the file dialog: ${String(e)}`);
    }
  }

  async function runExport() {
    if (exporting) return;

    const parsedLimit = Number(limit);

    if (
      !Number.isInteger(parsedLimit) ||
      parsedLimit < 1 ||
      parsedLimit > MAX_LIMIT
    ) {
      setError(`Row limit must be between 1 and ${MAX_LIMIT}`);
      return;
    }

    if (!useAllColumns && selectedColumns.length === 0) {
      setError("Select at least one column");
      return;
    }

    if (!path.trim()) {
      setError("Choose an output file first");
      return;
    }

    if (format === "sql" && needsSqlKey && !sqlKeyColumn) {
      setError("Select a key column for this SQL statement");
      return;
    }

    setError("");
    setResult(null);
    setExporting(true);

    try {
      const includeFileHeader =
        includeHeader && (format === "csv" || format === "tsv");
      const exportedColumns =
        source.kind === "table" && useAllColumns
          ? []
          : effectiveColumns;

      const inferredTypes: Record<string, string> = {};

      if (source.kind === "query") {
        for (const column of effectiveColumns) {
          const sample = source.rows.find(
            row => row[column] !== null && row[column] !== undefined
          )?.[column];

          if (column.toLowerCase() === "time") {
            inferredTypes[column] = "timestamp";
          } else if (typeof sample === "number") {
            inferredTypes[column] = Number.isInteger(sample) ? "int64" : "float64";
          } else if (typeof sample === "boolean") {
            inferredTypes[column] = "bool";
          } else {
            inferredTypes[column] = "utf8";
          }
        }
      }

      const typesByColumn =
        source.kind === "table" ? columnTypes : inferredTypes;

      const sqlOptions = {
        sqlStatement,
        sqlDialect,
        sqlSchema: table?.schema ?? "",
        sqlTable:
          source.kind === "table"
            ? source.table.name
            : (source.tableName || "query_result"),
        columnTypes: exportedColumns.map(
          column => typesByColumn[column] ?? ""
        ),
        sqlKeyColumn:
          format === "sql" && needsSqlKey ? sqlKeyColumn : undefined,
        serverUrl: connection.url,
        productName: serverInfo?.product_name ?? "",
        version: serverInfo?.version ?? "",
        revision: serverInfo?.revision ?? "",
        sqlFilter:
          source.kind === "table" ? predicate.trim() || undefined : undefined,
        sqlLimit: parsedLimit
      };

      const exported =
        source.kind === "table"
          ? await influxApi.exportTable(connection, {
              database: source.database,
              schema: source.table.schema,
              table: source.table.name,
              format,
              columns: exportedColumns,
              predicate: predicate.trim() || undefined,
              limit: parsedLimit,
              includeHeader: includeFileHeader,
              csvDelimiter,
              ...sqlOptions,
              path: path.trim()
            })
          : await influxApi.exportRows({
              database: source.database,
              rows: source.rows.slice(0, parsedLimit),
              columns: exportedColumns,
              format,
              includeHeader: includeFileHeader,
              csvDelimiter,
              ...sqlOptions,
              path: path.trim()
            });

      setResult(exported);
    } catch (e) {
      setError(String(e));
    } finally {
      setExporting(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget && !exporting) {
          onClose();
        }
      }}
    >
      <div
        className="modal-dialog export-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-title"
      >
        <div className="modal-header">
          <div>
            <h2 id="export-title">
              {isQuery ? t("export.titleQuery") : t("export.title")}
            </h2>
            <p>{sourceLabel}</p>
          </div>

          <button
            className="icon-button"
            onClick={onClose}
            disabled={exporting}
            title={t("common.dismiss")}
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {isQuery && (
            <pre className="export-query-preview">{source.query}</pre>
          )}

          <div className="export-row-two">
            <label>
              {t("export.format")}
              <select
                value={format}
                onChange={event => setFormat(event.target.value as ExportFormat)}
                disabled={exporting}
              >
                {FORMATS.map(item => (
                  <option key={item} value={item}>
                    {item.toUpperCase()}
                  </option>
                ))}
              </select>
            </label>

            <label>
              {t("export.limit")}
              <input
                type="number"
                min={1}
                max={MAX_LIMIT}
                value={limit}
                onChange={event => setLimit(event.target.value)}
                disabled={exporting}
              />
            </label>
          </div>

          <div className="export-section">
            <div className="export-section-header">
              <h3>{t("export.columns")}</h3>
              <div className="export-select-actions">
                <button
                  type="button"
                  className="small-button"
                  onClick={() => {
                    setUseAllColumns(true);
                    setSelectedColumns([]);
                  }}
                  disabled={exporting}
                >
                  {t("export.selectAll")}
                </button>
                <button
                  type="button"
                  className="small-button"
                  onClick={() => {
                    setUseAllColumns(false);
                    setSelectedColumns([]);
                  }}
                  disabled={exporting || columns.length === 0}
                >
                  {t("export.clearAll")}
                </button>
              </div>
            </div>

            {loadingColumns ? (
              <div className="explorer-empty">
                <Loader2 size={15} className="spin" />
                {t("export.loadingColumns")}
              </div>
            ) : columns.length === 0 ? (
              <div className="explorer-empty">{t("export.allColumns")}</div>
            ) : (
              <div className="export-columns">
                {columns.map(column => (
                  <label className="export-check" key={column}>
                    <input
                      type="checkbox"
                      checked={effectiveColumns.includes(column)}
                      onChange={() => toggleColumn(column)}
                      disabled={exporting}
                    />
                    <span>{column}</span>
                  </label>
                ))}
              </div>
            )}

            <p className="form-hint">{t("export.columnsHint")}</p>
          </div>

          {!isQuery && (
            <label>
              {t("export.where")}
              <input
                type="text"
                value={predicate}
                onChange={event => setPredicate(event.target.value)}
                placeholder={t("export.wherePlaceholder")}
                disabled={exporting}
              />
            </label>
          )}

          {(format === "csv" || format === "tsv") && (
            <div className="export-options-row">
              <label className="export-check">
                <input
                  type="checkbox"
                  checked={includeHeader}
                  onChange={event => setIncludeHeader(event.target.checked)}
                  disabled={exporting}
                />
                <span>{t("export.includeHeader")}</span>
              </label>

              {format === "csv" && (
                <label className="export-delimiter">
                  <span>{t("export.delimiter")}</span>
                  <select
                    value={csvDelimiter}
                    onChange={event =>
                      setCsvDelimiter(event.target.value as CsvDelimiter)
                    }
                    disabled={exporting}
                  >
                    <option value=",">{t("export.delimiterComma")}</option>
                    <option value=";">{t("export.delimiterSemicolon")}</option>
                  </select>
                </label>
              )}
            </div>
          )}

          {format === "sql" && (
            <div className="export-sql-options">
              <label>
                {t("export.sqlDialect")}
                <select
                  value={sqlDialect}
                  onChange={event => setSqlDialect(event.target.value as SqlDialect)}
                  disabled={exporting}
                >
                  <option value="postgres">{t("export.dialectPostgres")}</option>
                  <option value="mysql">{t("export.dialectMysql")}</option>
                  <option value="sqlite">{t("export.dialectSqlite")}</option>
                </select>
              </label>

              <label>
                {t("export.sqlStatement")}
                <select
                  value={sqlStatement}
                  onChange={event =>
                    setSqlStatement(event.target.value as SqlStatement)
                  }
                  disabled={exporting}
                >
                  <option value="insert">{t("export.sqlInsert")}</option>
                  <option value="update">{t("export.sqlUpdate")}</option>
                  <option value="replace">{t("export.sqlReplace")}</option>
                </select>
              </label>

              {needsSqlKey && (
                <label>
                  {t("export.sqlKeyColumn")}
                  <select
                    value={sqlKeyColumn}
                    onChange={event => setSqlKeyColumn(event.target.value)}
                    disabled={exporting}
                  >
                    {columns.length === 0 ? (
                      <option value="">{t("export.allColumns")}</option>
                    ) : (
                      columns.map(column => (
                        <option key={column} value={column}>
                          {column}
                        </option>
                      ))
                    )}
                  </select>
                </label>
              )}
            </div>
          )}

          <div className="export-destination">
            <label>
              {t("export.destination")}
              <input
                type="text"
                value={path}
                onChange={event => setPath(event.target.value)}
                placeholder={t("export.pathPlaceholder")}
                disabled={exporting}
              />
            </label>
            <button
              type="button"
              className="secondary-button"
              onClick={() => void browse()}
              disabled={exporting}
            >
              {t("export.browse")}
            </button>
          </div>

          <p className="form-hint">
            {format === "sql"
              ? t("export.sqlHint")
              : isQuery
                ? t("export.queryHint")
                : t("export.hint")}
          </p>

          {error && (
            <div className="export-message error">
              <AlertCircle size={15} />
              <span>{error}</span>
            </div>
          )}

          {result && (
            <div className="export-message success">
              <CheckCircle2 size={15} />
              <span>
                {t("export.success")} · {result.rows} rows · {result.bytes} bytes
                <br />
                <small>{result.path}</small>
              </span>
            </div>
          )}

          <div className="form-actions">
            <button
              type="button"
              className="connect-button"
              onClick={() => void runExport()}
              disabled={
                exporting ||
                loadingColumns ||
                (!useAllColumns && selectedColumns.length === 0) ||
                (format === "sql" && needsSqlKey && !sqlKeyColumn)
              }
            >
              {exporting ? (
                <Loader2 size={15} className="spin" />
              ) : (
                <Download size={15} />
              )}
              {t("export.run")}
            </button>

            <button
              type="button"
              className="secondary-button"
              onClick={onClose}
              disabled={exporting}
            >
              {t("common.cancel")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
