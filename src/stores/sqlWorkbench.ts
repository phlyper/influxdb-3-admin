import { create } from "zustand";

interface SqlWorkbenchState {
  sqlByConnection: Record<string, string>;
  dbByConnection: Record<string, string>;
  tableByConnection: Record<string, string>;
  showSystemTables: boolean;
  setSql: (connectionId: string, sql: string) => void;
  setDb: (connectionId: string, db: string) => void;
  setTable: (connectionId: string, table: string) => void;
  setShowSystemTables: (show: boolean) => void;
  openInWorkbench: (connectionId: string, db: string, table?: string) => void;
}

export const useSqlWorkbenchStore = create<SqlWorkbenchState>(set => ({
  sqlByConnection: {},
  dbByConnection: {},
  tableByConnection: {},
  showSystemTables: false,
  setSql: (connectionId, sql) =>
    set(state => ({
      sqlByConnection: {
        ...state.sqlByConnection,
        [connectionId]: sql
      }
    })),
  setDb: (connectionId, db) =>
    set(state => ({
      dbByConnection: {
        ...state.dbByConnection,
        [connectionId]: db
      }
    })),
  setTable: (connectionId, table) =>
    set(state => ({
      tableByConnection: {
        ...state.tableByConnection,
        [connectionId]: table
      }
    })),
  setShowSystemTables: show => set({ showSystemTables: show }),
  openInWorkbench: (connectionId, db, table) =>
    set(state => ({
      dbByConnection: {
        ...state.dbByConnection,
        [connectionId]: db
      },
      tableByConnection: table
        ? { ...state.tableByConnection, [connectionId]: table }
        : state.tableByConnection
    }))
}));
