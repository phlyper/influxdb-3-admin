import { create } from "zustand";
import { persist } from "zustand/middleware";

export type Language = "en" | "fr";

interface SettingsState {
  language: Language;
  sidebarCollapsed: boolean;
  setLanguage: (language: Language) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebar: () => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    set => ({
      language: "en",
      sidebarCollapsed: false,
      setLanguage: language => set({ language }),
      setSidebarCollapsed: collapsed => set({ sidebarCollapsed: collapsed }),
      toggleSidebar: () => set(state => ({ sidebarCollapsed: !state.sidebarCollapsed }))
    }),
    { name: "influxadmin-settings" }
  )
);
