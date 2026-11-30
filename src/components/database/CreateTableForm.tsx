import { useState } from "react";
import type { FormEvent } from "react";
import { AlertCircle, Plus, Trash2 } from "lucide-react";

import type {
  CreateTableInput,
  TableFieldInput,
  TableFieldType
} from "../../types/explorer";

interface Props {
  database: string;
  busy: boolean;
  onCancel: () => void;
  onCreate: (input: CreateTableInput) => Promise<void>;
}

const FIELD_TYPES: TableFieldType[] = [
  "utf8",
  "int64",
  "uint64",
  "float64",
  "bool"
];

export default function CreateTableForm({
  database,
  busy,
  onCancel,
  onCreate
}: Props) {
  const [table, setTable] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [retention, setRetention] = useState("");
  const [fields, setFields] = useState<TableFieldInput[]>([]);
  const [error, setError] = useState("");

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

    const name = table.trim();

    if (!name) {
      setError("Table name is required");
      return;
    }

    setError("");

    const tags = tagsText
      .split(",")
      .map(tag => tag.trim())
      .filter(Boolean);

    const cleanedFields = fields
      .map(field => ({ name: field.name.trim(), type: field.type }))
      .filter(field => field.name.length > 0);

    try {
      await onCreate({
        database,
        table: name,
        tags,
        fields: cleanedFields,
        retention_period: retention.trim() || null
      });
    } catch (e) {
      setError(String(e));
    }
  }

  return (
    <form className="create-table-form" onSubmit={event => void submit(event)}>
      <h3>Create table in {database}</h3>

      <label>
        Table name
        <input
          value={table}
          onChange={event => setTable(event.target.value)}
          placeholder="measurements"
          disabled={busy}
        />
      </label>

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
              setFields(previous => [...previous, { name: "", type: "utf8" }])
            }
            disabled={busy}
          >
            <Plus size={13} />
            Add field
          </button>
        </div>

        {fields.length === 0 ? (
          <p className="form-hint">
            No fields defined. You can add them later with the schema API.
          </p>
        ) : (
          fields.map((field, index) => (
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
                title="Remove field"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))
        )}
      </div>

      <label>
        Retention period (optional)
        <input
          value={retention}
          onChange={event => setRetention(event.target.value)}
          placeholder="30d"
          disabled={busy}
        />
      </label>

      {error && (
        <div className="create-table-error">
          <AlertCircle size={14} />
          <span>{error}</span>
        </div>
      )}

      <div className="form-actions">
        <button type="submit" className="connect-button" disabled={busy}>
          Create table
        </button>
        <button
          type="button"
          className="secondary-button"
          onClick={onCancel}
          disabled={busy}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
