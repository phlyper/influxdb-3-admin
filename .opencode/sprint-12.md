# Sprint 12 - Opérations réalisées (30/11/2026)

## Objectif
Mettre en place le SQL Workbench et les bases de personnalisation de l’application (persistance éditeur, i18n, settings).

## Réalisations

### 1. SQL Workbench
- Ajout de la vue **SQL Workbench** dans `src/App.tsx` (navigation sidebar, onglets header, carte dashboard).
- Création de `src/components/query/SqlWorkbench.tsx` :
  - éditeur SQL (textarea monospace),
  - exécution via bouton Run et raccourci `Ctrl+Enter`,
  - sélection de base,
  - chargement des métadonnées (`list_databases`, `list_tables`, `get_table_columns`) pour l’autocomplétion,
  - autocomplétion mots-clés SQL + noms de tables + colonnes `table.colonne`,
  - affichage résultats en tableau dynamique (parsing JSON/JSONL), durée d’exécution et nombre de lignes, affichage brut si aucune ligne.

### 2. Templates SQL
- Ajout sous l’éditeur d’un sélecteur de table et de boutons de templates :
  - `SELECT *`
  - `SELECT cols`
  - `INSERT`
  - `DELETE`
- Les templates sont générés à partir de la table sélectionnée et des colonnes connues (placeholders si métadonnées indisponibles).

### 3. Persistance état éditeur SQL (Zustand)
- Création du store `src/stores/sqlWorkbench.ts` avec Zustand.
- Conservation du SQL par connexion (`sqlByConnection[connectionId]`) lors de la navigation entre vues.
- Initialisation de l’éditeur depuis le store avec SQL par défaut.

### 4. Internationalisation (EN/FR)
- Ajout d’un système i18n léger :
  - `src/i18n/en.ts`
  - `src/i18n/fr.ts`
  - `src/i18n/index.ts` (`useI18n`, typage `TranslationKey` basé sur `en`)
- Ajout du store settings persistant `src/stores/settings.ts` (Zustand `persist`, clé `influxadmin-settings`) avec `language: en|fr`.
- Ajout de la vue Settings : `src/components/settings/SettingsView.tsx` avec sélecteur de langue.
- Intégration des traductions dans le shell principal (`App.tsx`) et le SQL Workbench.
- Ajout des dépendances `i18next` et `react-i18next` dans `package.json` (paquets installés ; câblage i18next complet non encore migré).

## Fichiers principaux
- `src/App.tsx`
- `src/components/query/SqlWorkbench.tsx`
- `src/components/settings/SettingsView.tsx`
- `src/i18n/en.ts`
- `src/i18n/fr.ts`
- `src/i18n/index.ts`
- `src/stores/settings.ts`
- `src/stores/sqlWorkbench.ts`
- `src/index.css`
- `package.json`
- `package-lock.json`

## Validation
- `npm run build` ✅
- `cargo check --manifest-path src-tauri/Cargo.toml` ✅ (lors des changements concernés)

## Limites / notes
- L’autocomplétion colonnes repose principalement sur les tables chargées (schéma `iox`) ; saisie manuelle possible pour autres cas.
- Traduction couverte principalement pour shell principal, Settings et SQL Workbench ; autres écrans encore partiellement en texte dur.
- Vérification runtime non effectuée faute d’instance InfluxDB 3 Core authentifiée accessible.
