import { useI18n } from "../../i18n";
import type { Language } from "../../stores/settings";

export default function SettingsView() {
  const { language, setLanguage, t } = useI18n();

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
      </div>
    </section>
  );
}
