import { Download, Table2, Terminal, Trash2 } from "lucide-react";

import type { TableInfo } from "../../types/explorer";

interface Props {
  tables: TableInfo[];
  selected: TableInfo | null;
  loading: boolean;
  emptyMessage: string;
  onSelect: (table: TableInfo) => void;
  onOpenSql: (table: TableInfo) => void;
  onExport: (table: TableInfo) => void;
  onDelete: (table: TableInfo) => void;
  disabled?: boolean;
}

export default function TableList({
  tables,
  selected,
  loading,
  emptyMessage,
  onSelect,
  onOpenSql,
  onExport,
  onDelete,
  disabled = false
}: Props) {
  if (loading) {
    return <div className="explorer-empty">Loading tables...</div>;
  }

  if (tables.length === 0) {
    return <div className="explorer-empty">{emptyMessage}</div>;
  }

  return (
    <div className="table-list">
      {tables.map(table => {
        const active =
          selected?.name === table.name &&
          selected?.schema === table.schema;

        return (
          <div
            key={`${table.schema}.${table.name}`}
            className={`table-item-row ${active ? "active" : ""}`}
          >
            <button
              className="table-item-main"
              onClick={() => onSelect(table)}
            >
              <Table2 size={15} />

              <span className="table-name">{table.name}</span>

              {table.schema !== "iox" && (
                <span className="schema-badge">{table.schema}</span>
              )}
            </button>

            <div className="table-item-actions">
              <button
                className="icon-button tiny-icon-button"
                onClick={() => onOpenSql(table)}
                title={`Open ${table.name} in SQL Workbench`}
                disabled={disabled}
              >
                <Terminal size={13} />
              </button>

              <button
                className="icon-button tiny-icon-button"
                onClick={() => onExport(table)}
                title={`Export data from ${table.name}`}
                disabled={disabled}
              >
                <Download size={13} />
              </button>

              <button
                className="icon-button tiny-icon-button danger-icon-button"
                onClick={() => onDelete(table)}
                title={`Delete table ${table.name}`}
                disabled={disabled}
              >
                <Trash2 size={13} />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
