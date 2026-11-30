import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { AlertCircle, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";

import type {
  ColumnInfo,
  TableFieldInput,
  TableFieldType,
  TableInfo,
  UpdateTableInput
} from "../../types/explorer";

interface Props {
  database: string;
  table: TableInfo;
  columns: ColumnInfo[];
  loadingColumns: boolean;
  busy: boolean;
  onClose: () => void;
  onUpdate: (input: UpdateTableInput) => Promise<void>;
}

const FIELD_TYPES: TableFieldType[] = [
  "utf8",
  "int64",
  "uint64",
  "float64",
  "bool"
];

export default function TableStructureModal({
  database,
  table,
  columns,
  loadingColumns,
  busy,
  onClose,
  onUpdate
}: Props) {
  const [tagsText, setTagsText] = useState("");
  const [fields, setFields] = useState<TableFieldInput[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !busy) {
        onClose();
      }
    }

    window.addEventListener("keydown", onKeyDown);

    return () => window.removeEventListener("keydown", onKeyDown);
  }, [busy, onClose]);

  function updateField(index: number, patch: Partial<TableFieldInput>) {
    setFields(previous =>
      previous.map((field, position) =>
        position === index ? { ...field, ...patch } : field
      )
    );
  }

  function removeField(index: number) {
    setFields(previous => previous.filter((_, position) => position !== index));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const tags = tagsText
      .split(",")
      .map(tag => tag.trim())
      .filter(Boolean);

    const cleanedFields = fields
      .map(field => ({ name: field.name.trim(), type: field.type }))
      .filter(field => field.name.length > 0);

    if (tags.length === 0 && cleanedFields.length === 0) {
      setError("Add at least one tag or field column");
      return;
    }

    const existing = new Set(
      columns.map(column => column.name.toLowerCase())
    );

    const duplicate = [...tags, ...cleanedFields.map(field => field.name)]
      .find(name => existing.has(name.toLowerCase()));

    if (duplicate) {
      setError(`Column "${duplicate}" already exists in this table`);
      return;
    }

    setError("");

    try {
      await onUpdate({
        database,
        table: table.name,
        tags,
        fields: cleanedFields
      });
    } catch (e) {
      setError(String(e));
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget && !busy) {
          onClose();
        }
      }}
    >
      <div
        className="modal-dialog table-structure-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="table-structure-title"
      >
        <div className="modal-header">
          <div>
            <h2 id="table-structure-title">Table structure</h2>
            <p>
              {database} · {table.name}
            </p>
          </div>

          <button
            className="icon-button"
            onClick={onClose}
            disabled={busy}
            title="Close"
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="structure-warning">
            <AlertCircle size={15} />
            <span>
              InfluxDB 3 Core only supports <strong>adding</strong> columns.
              Renaming, changing the type, or dropping a column is not
              supported by the server.
            </span>
          </div>

          <h3>Current columns ({columns.length})</h3>

          <div className="structure-columns">
            {loadingColumns ? (
              <div className="explorer-empty">
                <Loader2 size={15} className="spin" />
                Loading columns...
              </div>
            ) : columns.length === 0 ? (
              <div className="explorer-empty">No columns found.</div>
            ) : (
              columns.map(column => (
                <div className="structure-column" key={column.name}>
                  <span className="structure-column-name">
                    {column.name}
                  </span>
                  <span className="structure-column-type">
                    {column.data_type}
                  </span>
                  <button
                    className="icon-button"
                    disabled
                    title="Editing a column is not supported by InfluxDB 3 Core"
                  >
                    <Pencil size={13} />
                  </button>
                  <button
                    className="icon-button"
                    disabled
                    title="Deleting a column is not supported by InfluxDB 3 Core"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))
            )}
          </div>

          <form onSubmit={event => void submit(event)}>
            <h3>Add columns</h3>

            <label>
              Tags
              <input
                value={tagsText}
                onChange={event => setTagsText(event.target.value)}
                placeholder="host, region (comma separated)"
                disabled={busy}
              />
            </label>

            <div className="table-fields">
              <div className="table-fields-title">
                <span>Fields</span>
                <button
                  type="button"
                  className="small-button"
                  onClick={() =>
                    setFields(previous => [
                      ...previous,
                      { name: "", type: "utf8" }
                    ])
                  }
                  disabled={busy}
                >
                  <Plus size={13} />
                  Add field
                </button>
              </div>

              {fields.map((field, index) => (
                <div className="table-field-row" key={index}>
                  <input
                    value={field.name}
                    onChange={event =>
                      updateField(index, { name: event.target.value })
                    }
                    placeholder="field name"
                    disabled={busy}
                  />

                  <select
                    value={field.type}
                    onChange={event =>
                      updateField(index, {
                        type: event.target.value as TableFieldType
                      })
                    }
                    disabled={busy}
                  >
                    {FIELD_TYPES.map(type => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => removeField(index)}
                    disabled={busy}
                    title="Remove this row"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>

            {error && (
              <div className="create-table-error">
                <AlertCircle size={14} />
                <span>{error}</span>
              </div>
            )}

            <div className="form-actions">
              <button type="submit" className="connect-button" disabled={busy}>
                Add columns
              </button>
              <button
                type="button"
                className="secondary-button"
                onClick={onClose}
                disabled={busy}
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
