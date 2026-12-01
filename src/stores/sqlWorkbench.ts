import { create } from "zustand";

interface SqlWorkbenchState {
  sqlByConnection: Record<string, string>;
  setSql: (connectionId: string, sql: string) => void;
}

export const useSqlWorkbenchStore = create<SqlWorkbenchState>(set => ({
  sqlByConnection: {},
  setSql: (connectionId, sql) =>
    set(state => ({
      sqlByConnection: {
        ...state.sqlByConnection,
        [connectionId]: sql
      }
    }))
}));
