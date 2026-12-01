import { create } from "zustand";
import { persist } from "zustand/middleware";

export type Language = "en" | "fr";
export type WorkbenchLayout = "horizontal" | "vertical";
export type HeaderCase = "uppercase" | "lowercase" | "default";

interface SettingsState {
  language: Language;
  sidebarCollapsed: boolean;
  debugMode: boolean;
  debugPanel: boolean;
  workbenchLayout: WorkbenchLayout;
  headerCase: HeaderCase;
  setLanguage: (language: Language) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebar: () => void;
  setDebugMode: (enabled: boolean) => void;
  setDebugPanel: (visible: boolean) => void;
  setWorkbenchLayout: (layout: WorkbenchLayout) => void;
  setHeaderCase: (headerCase: HeaderCase) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    set => ({
      language: "en",
      sidebarCollapsed: false,
      debugMode: false,
      debugPanel: false,
      workbenchLayout: "horizontal",
      headerCase: "uppercase",
      setLanguage: language => set({ language }),
      setSidebarCollapsed: collapsed => set({ sidebarCollapsed: collapsed }),
      toggleSidebar: () => set(state => ({ sidebarCollapsed: !state.sidebarCollapsed })),
      setDebugMode: enabled => set({ debugMode: enabled }),
      setDebugPanel: visible => set({ debugPanel: visible }),
      setWorkbenchLayout: layout => set({ workbenchLayout: layout }),
      setHeaderCase: headerCase => set({ headerCase })
    }),
    { name: "influxadmin-settings" }
  )
);
