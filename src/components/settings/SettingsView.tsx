import { useI18n } from "../../i18n";
import { useSettingsStore } from "../../stores/settings";
import type { Language } from "../../stores/settings";
import AppSwitch from "../ui/AppSwitch";

export default function SettingsView() {
  const { language, setLanguage, t } = useI18n();
  const debugMode = useSettingsStore(s => s.debugMode);
  const debugPanel = useSettingsStore(s => s.debugPanel);
  const setDebugMode = useSettingsStore(s => s.setDebugMode);
  const setDebugPanel = useSettingsStore(s => s.setDebugPanel);

  return (
    <section className="settings-view">
      <div className="settings-header">
        <h2>{t("settings.title")}</h2>
        <p>{t("settings.description")}</p>
      </div>

      <div className="settings-card">
        <div className="settings-row">
          <div>
            <h3>{t("settings.language")}</h3>
            <p>{t("settings.languageDesc")}</p>
          </div>

          <select
            value={language}
            onChange={event => setLanguage(event.target.value as Language)}
          >
            <option value="en">{t("settings.english")}</option>
            <option value="fr">{t("settings.french")}</option>
          </select>
        </div>

        <div className="settings-row settings-row-border">
          <div>
            <h3>{t("settings.debugMode")}</h3>
            <p>{t("settings.debugModeDesc")}</p>
          </div>
          <label className="panel-toggle">
            <AppSwitch
              checked={debugMode}
              onChange={setDebugMode}
              aria-label={t("settings.debugMode")}
            />
            {t("settings.enable")}
          </label>
        </div>

        <div className="settings-row settings-row-border">
          <div>
            <h3>{t("settings.debugPanel")}</h3>
            <p>{t("settings.debugPanelDesc")}</p>
          </div>
          <label className="panel-toggle">
            <AppSwitch
              checked={debugPanel}
              onChange={setDebugPanel}
              aria-label={t("settings.debugPanel")}
            />
            {t("settings.show")}
          </label>
        </div>
      </div>
    </section>
  );
}
