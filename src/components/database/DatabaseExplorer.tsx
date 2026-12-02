import { useEffect, useState } from "react";
import {
  AlertCircle,
  Database,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Terminal,
  Trash2
} from "lucide-react";

import { influxApi, Connection } from "../../services/tauri";
import { useSqlWorkbenchStore } from "../../stores/sqlWorkbench";
import { useDataExplorerStore } from "../../stores/dataExplorer";
import type {
  ColumnInfo,
  CreateTableInput,
  TableInfo,
  UpdateTableInput
} from "../../types/explorer";
import CreateTableForm from "./CreateTableForm";
import TableList from "./TableList";
import SchemaViewer from "./SchemaViewer";
import TableStructureModal from "./TableStructureModal";
import ExportModal from "./ExportModal";
import AppSwitch from "../ui/AppSwitch";

interface Props {
  connection: Connection;
  onOpenWorkbench?: () => void;
}

export default function DatabaseExplorer({ connection, onOpenWorkbench }: Props) {
  const openInWorkbench = useSqlWorkbenchStore(state => state.openInWorkbench);
  const setWorkbenchShowSystemTables = useSqlWorkbenchStore(
    state => state.setShowSystemTables
  );
  const storedDb = useDataExplorerStore(s => s.dbByConnection[connection.id]);
  const storedTable = useDataExplorerStore(s => s.tableByConnection[connection.id]);
  const storedShowSystem = useDataExplorerStore(s => s.showSystemTablesByConnection[connection.id]);
  const setStoredDb = useDataExplorerStore(s => s.setDb);
  const setStoredTable = useDataExplorerStore(s => s.setTable);
  const setStoredShowSystem = useDataExplorerStore(s => s.setShowSystemTables);

  const [databases, setDatabases] = useState<string[]>([]);
  const [selectedDatabase, setSelectedDatabaseState] = useState<string | null>(storedDb ?? null);

  const [tables, setTables] = useState<TableInfo[]>([]);
  const [selectedTable, setSelectedTable] = useState<TableInfo | null>(null);
  const [columns, setColumns] = useState<ColumnInfo[]>([]);

  const [newDatabase, setNewDatabase] = useState("");
  const [showSystemTables, setShowSystemTablesState] = useState(storedShowSystem ?? false);
  const [showCreateTable, setShowCreateTable] = useState(false);
  const [showStructureModal, setShowStructureModal] = useState(false);
  const [exportTable, setExportTable] = useState<TableInfo | null>(null);

  function setSelectedDatabase(db: string | null) {
    setSelectedDatabaseState(db);
    setStoredDb(connection.id, db ?? "");
  }

  function setShowSystemTables(show: boolean) {
    setShowSystemTablesState(show);
    setStoredShowSystem(connection.id, show);
  }

  const [loadingDatabases, setLoadingDatabases] = useState(false);
  const [loadingTables, setLoadingTables] = useState(false);
  const [loadingColumns, setLoadingColumns] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  const [error, setError] = useState("");

  async function loadDatabases(preferredDatabase?: string) {
    setLoadingDatabases(true);
    setError("");

    try {
      const names = await influxApi.databases(connection);
      const sorted = [...names].sort((a, b) => a.localeCompare(b));

      setDatabases(sorted);

      setSelectedDatabaseState(previous => {
        let next: string | null;
        if (preferredDatabase && sorted.includes(preferredDatabase)) {
          next = preferredDatabase;
        } else if (previous && sorted.includes(previous)) {
          next = previous;
        } else if (storedDb && sorted.includes(storedDb)) {
          next = storedDb;
        } else {
          next = sorted[0] ?? null;
        }
        setStoredDb(connection.id, next ?? "");
        return next;
      });
    } catch (e) {
      setError(String(e));
      setDatabases([]);
      setSelectedDatabaseState(null);
      setStoredDb(connection.id, "");
    } finally {
      setLoadingDatabases(false);
    }
  }

  async function loadTables(database: string, preferredTable?: string) {
    setLoadingTables(true);
    setError("");

    try {
      const result = await influxApi.tables(connection, database);

      setTables(result);

      setSelectedTable(previous => {
        if (
          preferredTable &&
          result.some(table => table.name === preferredTable)
        ) {
          const found = result.find(table => table.name === preferredTable) ?? null;
          setStoredTable(connection.id, found?.name ?? "");
          return found;
        }

        if (
          previous &&
          result.some(
            table =>
              table.name === previous.name &&
              table.schema === previous.schema
          )
        ) {
          setStoredTable(connection.id, previous.name);
          return previous;
        }

        if (storedTable) {
          const found = result.find(table => table.name === storedTable) ?? null;
          if (found) {
            setStoredTable(connection.id, found.name);
            return found;
          }
        }

        const fallback = result[0] ?? null;
        setStoredTable(connection.id, fallback?.name ?? "");
        return fallback;
      });
    } catch (e) {
      setError(String(e));
      setTables([]);
      setSelectedTable(null);
      setStoredTable(connection.id, "");
    } finally {
      setLoadingTables(false);
    }
  }

  useEffect(() => {
    void loadDatabases();
  }, [connection.id, connection.url]);

  useEffect(() => {
    if (!selectedDatabase) {
      setTables([]);
      setSelectedTable(null);
      return;
    }

    void loadTables(selectedDatabase);
  }, [selectedDatabase, connection.id, connection.url]);

  useEffect(() => {
    setShowCreateTable(false);
    setShowStructureModal(false);
    setExportTable(null);
  }, [selectedDatabase]);

  useEffect(() => {
    if (!selectedDatabase || !selectedTable) {
      setColumns([]);
      return;
    }

    let cancelled = false;

    setLoadingColumns(true);
    setError("");

    influxApi
      .columns(
        connection,
        selectedDatabase,
        selectedTable.schema,
        selectedTable.name
      )
      .then(result => {
        if (!cancelled) {
          setColumns(result);
        }
      })
      .catch(e => {
        if (!cancelled) {
          setError(String(e));
          setColumns([]);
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
  }, [selectedDatabase, selectedTable, connection.id, connection.url]);

  useEffect(() => {
    const visible = showSystemTables
      ? tables
      : tables.filter(table => table.schema === "iox");

    if (
      selectedTable &&
      !visible.some(
        table =>
          table.name === selectedTable.name &&
          table.schema === selectedTable.schema
      )
    ) {
      setSelectedTable(visible[0] ?? null);
    }
  }, [showSystemTables, tables, selectedTable]);

  const visibleTables = showSystemTables
    ? tables
    : tables.filter(table => table.schema === "iox");

  async function createDatabase() {
    const name = newDatabase.trim();

    if (!name) {
      return;
    }

    setBusyAction(true);
    setError("");

    try {
      await influxApi.createDatabase(connection, name);
      setNewDatabase("");
      await loadDatabases(name);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusyAction(false);
    }
  }

  async function deleteDatabase() {
    if (!selectedDatabase || busyAction) {
      return;
    }

    const confirmed = window.confirm(
      `Delete database "${selectedDatabase}"? This cannot be undone.`
    );

    if (!confirmed) {
      return;
    }

    setBusyAction(true);
    setError("");

    try {
      await influxApi.deleteDatabase(connection, selectedDatabase);
      await loadDatabases();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusyAction(false);
    }
  }

  async function createTable(input: CreateTableInput) {
    if (!selectedDatabase) {
      throw new Error("Select a database first");
    }

    setBusyAction(true);

    try {
      await influxApi.createTable(connection, input);
      setShowCreateTable(false);
      await loadTables(selectedDatabase, input.table);
    } finally {
      setBusyAction(false);
    }
  }

  async function updateTable(input: UpdateTableInput) {
    if (!selectedDatabase || !selectedTable) {
      throw new Error("Select a table first");
    }

    const tableName = selectedTable.name;

    setBusyAction(true);

    try {
      await influxApi.updateTable(connection, input);
      setShowStructureModal(false);
      await loadTables(selectedDatabase, tableName);
    } finally {
      setBusyAction(false);
    }
  }

  async function deleteTable(table: TableInfo) {
    if (!selectedDatabase || busyAction) {
      return;
    }

    const confirmed = window.confirm(
      `Delete table "${table.name}" from "${selectedDatabase}"? This cannot be undone.`
    );

    if (!confirmed) {
      return;
    }

    setBusyAction(true);
    setError("");

    try {
      await influxApi.deleteTable(connection, selectedDatabase, table.name);
      await loadTables(selectedDatabase);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusyAction(false);
    }
  }

  function openDatabaseInWorkbench(database: string) {
    openInWorkbench(connection.id, database);
    onOpenWorkbench?.();
  }

  function openTableInWorkbench(table: TableInfo) {
    if (!selectedDatabase) return;

    // A system table must remain visible in the workbench select, otherwise
    // it would be filtered out and another table would be selected instead.
    if (table.schema !== "iox") {
      setWorkbenchShowSystemTables(true);
    }

    openInWorkbench(connection.id, selectedDatabase, table.name);
    onOpenWorkbench?.();
  }

  useEffect(() => {
    setStoredTable(connection.id, selectedTable?.name ?? "");
  }, [selectedTable, connection.id, setStoredTable]);

  const canDeleteDatabase =
    Boolean(selectedDatabase) &&
    selectedDatabase !== "_internal" &&
    !busyAction;

  return (
    <section className="explorer">
      <div className="explorer-toolbar">
        <div>
          <h2>Database Explorer</h2>
          <p>
            {connection.name} · {connection.url}
          </p>
        </div>

        <button
          className="secondary-button"
          onClick={() => void loadDatabases()}
          disabled={loadingDatabases}
        >
          <RefreshCw
            size={15}
            className={loadingDatabases ? "spin" : ""}
          />
          Refresh
        </button>
      </div>

      {error && (
        <div className="explorer-error">
          <AlertCircle size={17} />
          <span>{error}</span>
          <button onClick={() => setError("")}>Dismiss</button>
        </div>
      )}

      <div className="explorer-grid">
        <aside className="explorer-panel">
          <div className="panel-title">
            <span>
              <Database size={15} />
              Databases
            </span>
            <span className="panel-count">{databases.length}</span>
          </div>

          <div className="database-create">
            <input
              value={newDatabase}
              onChange={event => setNewDatabase(event.target.value)}
              onKeyDown={event => {
                if (event.key === "Enter") {
                  void createDatabase();
                }
              }}
              placeholder="New database name"
            />

            <button
              className="icon-button"
              onClick={() => void createDatabase()}
              disabled={busyAction || !newDatabase.trim()}
              title="Create database"
            >
              {busyAction ? (
                <Loader2 size={15} className="spin" />
              ) : (
                <Plus size={15} />
              )}
            </button>
          </div>

          <div className="database-list">
            {loadingDatabases ? (
              <div className="explorer-empty">
                <Loader2 size={15} className="spin" />
                Loading databases...
              </div>
            ) : databases.length === 0 ? (
              <div className="explorer-empty">No databases found.</div>
            ) : (
              databases.map(database => (
                <div
                  key={database}
                  className={`database-item-row ${
                    selectedDatabase === database ? "active" : ""
                  }`}
                >
                  <button
                    className="database-item-main"
                    onClick={() => setSelectedDatabase(database)}
                  >
                    <Database size={14} />
                    <span>{database}</span>
                  </button>

                  <button
                    className="icon-button tiny-icon-button"
                    onClick={() => openDatabaseInWorkbench(database)}
                    title={`Open ${database} in SQL Workbench`}
                  >
                    <Terminal size={13} />
                  </button>
                </div>
              ))
            )}
          </div>

          <button
            className="danger-button"
            onClick={() => void deleteDatabase()}
            disabled={!canDeleteDatabase}
          >
            <Trash2 size={14} />
            Delete database
          </button>
        </aside>

        <div className="explorer-panel">
          <div className="panel-title">
            <span>Tables</span>

            <div className="panel-title-actions">
              <label className="panel-toggle">
                <AppSwitch
                  checked={showSystemTables}
                  onChange={setShowSystemTables}
                  aria-label="Show system tables"
                />
                System
              </label>

              <button
                className="small-button"
                onClick={() => setShowCreateTable(true)}
                disabled={!selectedDatabase || busyAction}
                title={
                  selectedDatabase
                    ? `Create a table in ${selectedDatabase}`
                    : "Select a database first"
                }
              >
                <Plus size={13} />
                New Table
              </button>
            </div>
          </div>

          {showCreateTable && selectedDatabase && (
            <CreateTableForm
              database={selectedDatabase}
              busy={busyAction}
              onCancel={() => setShowCreateTable(false)}
              onCreate={createTable}
            />
          )}

          <TableList
            tables={visibleTables}
            selected={selectedTable}
            loading={loadingTables}
            emptyMessage={
              selectedDatabase
                ? "No tables found in this database."
                : "Select a database first."
            }
            onSelect={setSelectedTable}
            onOpenSql={openTableInWorkbench}
            onExport={setExportTable}
            onDelete={table => void deleteTable(table)}
            disabled={busyAction}
          />
        </div>

        <div className="explorer-panel schema-panel">
          <div className="panel-title">
            <span>Schema</span>

            <button
              className="small-button"
              onClick={() => setShowStructureModal(true)}
              disabled={!selectedTable || busyAction}
              title={
                selectedTable
                  ? `Edit structure of ${selectedTable.name}`
                  : "Select a table first"
              }
            >
              <Pencil size={13} />
              Edit structure
            </button>
          </div>

          <SchemaViewer
            table={selectedTable}
            columns={columns}
            loading={loadingColumns}
          />
        </div>
      </div>

      {showStructureModal && selectedDatabase && selectedTable && (
        <TableStructureModal
          database={selectedDatabase}
          table={selectedTable}
          columns={columns}
          loadingColumns={loadingColumns}
          busy={busyAction}
          onClose={() => setShowStructureModal(false)}
          onUpdate={updateTable}
        />
      )}

      {exportTable && selectedDatabase && (
        <ExportModal
          key={`${selectedDatabase}.${exportTable.schema}.${exportTable.name}`}
          connection={connection}
          source={{ kind: "table", database: selectedDatabase, table: exportTable }}
          onClose={() => setExportTable(null)}
        />
      )}
    </section>
  );
}
