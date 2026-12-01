import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Download, Loader2, X } from "lucide-react";
import { save } from "@tauri-apps/plugin-dialog";

import { influxApi } from "../../services/tauri";
import type { Connection, ExportFormat, ExportResult } from "../../services/tauri";
import { useI18n } from "../../i18n";
import type { TableInfo } from "../../types/explorer";

interface Props {
  connection: Connection;
  database: string;
  table: TableInfo;
  onClose: () => void;
}

const FORMATS: ExportFormat[] = ["csv", "tsv", "json", "jsonl"];
const DEFAULT_LIMIT = "1000";
const MAX_LIMIT = 100_000;

export default function ExportTableModal({
  connection,
  database,
  table,
  onClose
}: Props) {
  const { t } = useI18n();

  const [format, setFormat] = useState<ExportFormat>("csv");
  const [columns, setColumns] = useState<string[]>([]);
  const [useAllColumns, setUseAllColumns] = useState(true);
  const [selectedColumns, setSelectedColumns] = useState<string[]>([]);
  const [loadingColumns, setLoadingColumns] = useState(true);
  const [predicate, setPredicate] = useState("");
  const [limit, setLimit] = useState(DEFAULT_LIMIT);
  const [includeHeader, setIncludeHeader] = useState(true);
  const [path, setPath] = useState("");

  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<ExportResult | null>(null);

  useEffect(() => {
    let cancelled = false;

    influxApi
      .columns(connection, database, table.schema, table.name)
      .then(result => {
        if (!cancelled) {
          setColumns(result.map(column => column.name));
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
  }, [connection.id, connection.url, connection.token, database, table.schema, table.name]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !exporting) {
        onClose();
      }
    }

    window.addEventListener("keydown", onKeyDown);

    return () => window.removeEventListener("keydown", onKeyDown);
  }, [exporting, onClose]);

  const effectiveColumns = useAllColumns ? columns : selectedColumns;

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
        defaultPath: `${table.name}.${format}`,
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

    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > MAX_LIMIT) {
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

    setError("");
    setResult(null);
    setExporting(true);

    try {
      const exported = await influxApi.exportTable(connection, {
        database,
        schema: table.schema,
        table: table.name,
        format,
        columns: useAllColumns ? [] : selectedColumns,
        predicate: predicate.trim() || undefined,
        limit: parsedLimit,
        includeHeader: includeHeader && (format === "csv" || format === "tsv"),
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
            <h2 id="export-title">{t("export.title")}</h2>
            <p>
              {database} · {table.name}
            </p>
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

          {(format === "csv" || format === "tsv") && (
            <label className="export-check">
              <input
                type="checkbox"
                checked={includeHeader}
                onChange={event => setIncludeHeader(event.target.checked)}
                disabled={exporting}
              />
              <span>{t("export.includeHeader")}</span>
            </label>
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

          <p className="form-hint">{t("export.hint")}</p>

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
                (!useAllColumns && selectedColumns.length === 0)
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
