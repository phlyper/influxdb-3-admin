import { create } from "zustand";
import { persist } from "zustand/middleware";

export type Language = "en" | "fr";

interface SettingsState {
  language: Language;
  sidebarCollapsed: boolean;
  debugMode: boolean;
  debugPanel: boolean;
  setLanguage: (language: Language) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebar: () => void;
  setDebugMode: (enabled: boolean) => void;
  setDebugPanel: (visible: boolean) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    set => ({
      language: "en",
      sidebarCollapsed: false,
      debugMode: false,
      debugPanel: false,
      setLanguage: language => set({ language }),
      setSidebarCollapsed: collapsed => set({ sidebarCollapsed: collapsed }),
      toggleSidebar: () => set(state => ({ sidebarCollapsed: !state.sidebarCollapsed })),
      setDebugMode: enabled => set({ debugMode: enabled }),
      setDebugPanel: visible => set({ debugPanel: visible })
    }),
    { name: "influxadmin-settings" }
  )
);
