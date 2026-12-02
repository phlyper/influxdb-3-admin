import { invoke } from "@tauri-apps/api/core";

import type {
  ConnectionProfile,
  SaveConnectionInput
} from "../types/connections";
import type {
  ColumnInfo,
  CreateTableInput,
  TableInfo,
  UpdateTableInput
} from "../types/explorer";
import type { ServerInfo } from "../types/monitoring";
import { useDebugStore } from "../stores/debug";
import { useSettingsStore } from "../stores/settings";

function debugEnabled() {
  return useSettingsStore.getState().debugMode;
}

function logDebug(entry: {
  kind: "sql" | "api" | "error";
  label: string;
  request?: string;
  response?: string;
  status?: "ok" | "error";
}) {
  if (!debugEnabled()) return;
  useDebugStore.getState().addEntry(entry);
}

async function tracedInvoke<T>(
  command: string,
  args: Record<string, unknown>,
  label: string,
  kind: "sql" | "api" = "api",
  requestText?: string
): Promise<T> {
  const enabled = debugEnabled();
  const request =
    requestText ??
    JSON.stringify(
      { command, ...args, token: args.token ? "[redacted]" : undefined },
      null,
      2
    );

  try {
    const result = await invoke<T>(command, args);
    if (enabled) {
      logDebug({
        kind,
        label,
        request,
        response:
          typeof result === "string" ? result : JSON.stringify(result, null, 2),
        status: "ok"
      });
    }
    return result;
  } catch (e) {
    const message = String(e);
    if (enabled) {
      logDebug({
        kind: "error",
        label,
        request,
        response: message,
        status: "error"
      });
    }
    throw e;
  }
}

export interface Connection {
  id: string;
  name: string;
  url: string;
  token: string;
}

export type ExportFormat = "csv" | "tsv" | "json" | "jsonl" | "sql";
export type CsvDelimiter = "," | ";";
export type SqlStatement = "insert" | "update" | "replace";
export type SqlDialect = "postgres" | "mysql" | "sqlite";

export interface SqlExportOptions {
  sqlStatement: SqlStatement;
  sqlDialect: SqlDialect;
  sqlSchema: string;
  sqlTable: string;
  columnTypes: string[];
  sqlKeyColumn?: string;
  serverUrl: string;
  productName: string;
  version: string;
  revision: string;
  sqlFilter?: string;
  sqlLimit?: number;
}

export interface ExportTableInput extends SqlExportOptions {
  database: string;
  schema: string;
  table: string;
  format: ExportFormat;
  columns: string[];
  predicate?: string;
  limit: number;
  includeHeader: boolean;
  csvDelimiter: CsvDelimiter;
  path: string;
}

export interface ExportResult {
  path: string;
  rows: number;
  bytes: number;
}

export interface ExportRowsInput extends SqlExportOptions {
  database: string;
  rows: Record<string, unknown>[];
  columns: string[];
  format: ExportFormat;
  includeHeader: boolean;
  csvDelimiter: CsvDelimiter;
  path: string;
}

export const influxApi = {
  test: (connection: Connection) =>
    tracedInvoke<string>("test_connection", {
      url: connection.url,
      token: connection.token
    }, "test_connection"),

  serverInfo: (connection: Connection) =>
    tracedInvoke<ServerInfo>("server_info", {
      url: connection.url,
      token: connection.token
    }, "server_info"),

  metrics: (connection: Connection) =>
    tracedInvoke<string>("server_metrics", {
      url: connection.url,
      token: connection.token
    }, "server_metrics"),

  databases: (connection: Connection) =>
    tracedInvoke<string[]>("list_databases", {
      url: connection.url,
      token: connection.token
    }, "list_databases"),

  createDatabase: (connection: Connection, name: string) =>
    tracedInvoke<string>("create_database", {
      url: connection.url,
      token: connection.token,
      name
    }, "create_database"),

  deleteDatabase: (connection: Connection, name: string) =>
    tracedInvoke<string>("delete_database", {
      url: connection.url,
      token: connection.token,
      name
    }, "delete_database"),

  createTable: (connection: Connection, input: CreateTableInput) =>
    tracedInvoke<string>("create_table", {
      url: connection.url,
      token: connection.token,
      input
    }, "create_table"),

  updateTable: (connection: Connection, input: UpdateTableInput) =>
    tracedInvoke<string>("update_table", {
      url: connection.url,
      token: connection.token,
      input
    }, "update_table"),

  deleteTable: (connection: Connection, database: string, table: string) =>
    tracedInvoke<string>("delete_table", {
      url: connection.url,
      token: connection.token,
      database,
      table
    }, "delete_table"),

  query: (
    connection: Connection,
    database: string,
    query: string
  ) =>
    tracedInvoke<string>(
      "execute_sql",
      {
        url: connection.url,
        token: connection.token,
        database,
        query
      },
      "execute_sql",
      "sql",
      `POST /api/v3/query_sql\ndb=${database}\n\n${query}`
    ),

  writeLineProtocol: (
    connection: Connection,
    database: string,
    lineProtocol: string
  ) =>
    tracedInvoke<string>(
      "write_line_protocol",
      {
        url: connection.url,
        token: connection.token,
        database,
        lineProtocol
      },
      "write_line_protocol",
      "api",
      `POST /api/v3/write_lp?db=${database}\nContent-Type: text/plain\n\n${lineProtocol}`
    ),

  tables: (connection: Connection, database: string) =>
    tracedInvoke<TableInfo[]>("list_tables", {
      url: connection.url,
      token: connection.token,
      database
    }, "list_tables"),

  columns: (
    connection: Connection,
    database: string,
    schema: string,
    table: string
  ) =>
    tracedInvoke<ColumnInfo[]>("get_table_columns", {
      url: connection.url,
      token: connection.token,
      database,
      schema,
      table
    }, "get_table_columns"),

  exportTable: (connection: Connection, input: ExportTableInput) =>
    tracedInvoke<ExportResult>(
      "export_table",
      {
        url: connection.url,
        token: connection.token,
        database: input.database,
        schema: input.schema,
        table: input.table,
        format: input.format,
        columns: input.columns,
        predicate: input.predicate,
        limit: input.limit,
        includeHeader: input.includeHeader,
        csvDelimiter: input.csvDelimiter,
        sqlStatement: input.sqlStatement,
        sqlDialect: input.sqlDialect,
        sqlSchema: input.sqlSchema,
        sqlTable: input.sqlTable,
        columnTypes: input.columnTypes,
        sqlKeyColumn: input.sqlKeyColumn,
        serverUrl: input.serverUrl,
        productName: input.productName,
        version: input.version,
        revision: input.revision,
        sqlFilter: input.sqlFilter,
        sqlLimit: input.sqlLimit,
        path: input.path
      },
      "export_table",
      "sql",
      `EXPORT ${input.format.toUpperCase()} ${input.database}.${input.table}\ncolumns=${input.columns.join(", ") || "*"}\nwhere=${input.predicate || "(none)"}\nlimit=${input.limit}\npath=${input.path}`
    ),

  exportRows: (input: ExportRowsInput) =>
    tracedInvoke<ExportResult>(
      "export_rows",
      {
        database: input.database,
        rows: input.rows,
        columns: input.columns,
        format: input.format,
        includeHeader: input.includeHeader,
        csvDelimiter: input.csvDelimiter,
        sqlStatement: input.sqlStatement,
        sqlDialect: input.sqlDialect,
        sqlSchema: input.sqlSchema,
        sqlTable: input.sqlTable,
        columnTypes: input.columnTypes,
        sqlKeyColumn: input.sqlKeyColumn,
        serverUrl: input.serverUrl,
        productName: input.productName,
        version: input.version,
        revision: input.revision,
        sqlFilter: input.sqlFilter,
        sqlLimit: input.sqlLimit,
        path: input.path
      },
      "export_rows",
      "api",
      `EXPORT ${input.format.toUpperCase()} current result\nrows=${input.rows.length}\ncolumns=${input.columns.join(", ") || "*"}\npath=${input.path}`
    )
};

export const connectionApi = {
  list: () =>
    invoke<ConnectionProfile[]>("list_connection_profiles"),

  save: (input: SaveConnectionInput) =>
    invoke<ConnectionProfile>("save_connection_profile", { input }),

  remove: (id: string) =>
    invoke<void>("delete_connection_profile", { id }),

  token: (id: string) =>
    invoke<string>("get_connection_token", { id })
};
