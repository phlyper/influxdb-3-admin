import { create } from "zustand";

export type DebugKind = "sql" | "api" | "error";

export interface DebugEntry {
  id: string;
  at: string;
  kind: DebugKind;
  label: string;
  request?: string;
  response?: string;
  status?: "ok" | "error";
}

interface DebugState {
  entries: DebugEntry[];
  addEntry: (entry: Omit<DebugEntry, "id" | "at">) => void;
  clear: () => void;
}

export const useDebugStore = create<DebugState>(set => ({
  entries: [],
  addEntry: entry =>
    set(state => ({
      entries: [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
          at: new Date().toISOString(),
          ...entry
        },
        ...state.entries
      ].slice(0, 200)
    })),
  clear: () => set({ entries: [] })
}));