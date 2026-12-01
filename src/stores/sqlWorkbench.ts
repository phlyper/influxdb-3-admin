import { create } from "zustand";

interface SqlWorkbenchState {
  sqlByConnection: Record<string, string>;
  dbByConnection: Record<string, string>;
  setSql: (connectionId: string, sql: string) => void;
  setDb: (connectionId: string, db: string) => void;
}

export const useSqlWorkbenchStore = create<SqlWorkbenchState>(set => ({
  sqlByConnection: {},
  dbByConnection: {},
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
    }))
}));
