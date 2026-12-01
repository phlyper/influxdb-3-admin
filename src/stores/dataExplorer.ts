import { create } from "zustand";
import { persist } from "zustand/middleware";

interface DataExplorerState {
  dbByConnection: Record<string, string>;
  tableByConnection: Record<string, string>;
  showSystemTablesByConnection: Record<string, boolean>;
  setDb: (connectionId: string, db: string) => void;
  setTable: (connectionId: string, table: string) => void;
  setShowSystemTables: (connectionId: string, show: boolean) => void;
}

export const useDataExplorerStore = create<DataExplorerState>()(
  persist(
    set => ({
      dbByConnection: {},
      tableByConnection: {},
      showSystemTablesByConnection: {},
      setDb: (connectionId, db) =>
        set(state => ({
          dbByConnection: { ...state.dbByConnection, [connectionId]: db }
        })),
      setTable: (connectionId, table) =>
        set(state => ({
          tableByConnection: { ...state.tableByConnection, [connectionId]: table }
        })),
      setShowSystemTables: (connectionId, show) =>
        set(state => ({
          showSystemTablesByConnection: {
            ...state.showSystemTablesByConnection,
            [connectionId]: show
          }
        }))
    }),
    { name: "influxadmin-data-explorer" }
  )
);