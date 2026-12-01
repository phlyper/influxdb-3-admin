# Sprint 13 - Actions réalisées (01/12/2026)

## Objectif
Améliorer l’ergonomie du SQL Workbench et du Database Explorer, corriger les templates d’écriture pour InfluxDB 3 Core, ajouter la réduction de sidebar persistée et préparer la CI GitLab.

## Réalisations

### 1. SQL Workbench - persistance DB sélectionnée
- Extension de `src/stores/sqlWorkbench.ts` avec `dbByConnection` et `setDb`.
- `SqlWorkbench` initialise/restaure la base sélectionnée par connexion et synchronise la valeur après chargement/validation des bases.

### 2. Templates SQL adaptés au protocole InfluxDB 3 Core
- Remplacement du template `INSERT` SQL (non supporté via `query_sql`) par **WRITE LP** (line protocol) pour `POST /api/v3/write_lp`.
- `UPDATE` / `DELETE` : templates commentés de guidance car DML SQL non supporté via `/api/v3/query_sql` dans InfluxDB 3 Core (message/forme indicative selon version/config).
- Ajout du bouton template **UPDATE** dans la liste des templates.

### 3. Sidebar réductible et persistée
- `src/stores/settings.ts` : ajout `sidebarCollapsed`, `setSidebarCollapsed`, `toggleSidebar` (persisté dans `influxadmin-settings`).
- `src/App.tsx` : bouton toggle chevron dans la sidebar, classe `sidebar-collapsed`, masquage des labels/actions secondaires en mode réduit, `title` conservés pour accessibilité.
- `src/index.css` : styles sidebar réduite (72px), transition, centrage icônes.
- i18n : clés `sidebar.collapse` / `sidebar.expand` ajoutées en EN/FR.

### 4. Database Explorer - actions améliorées
- **Suppression de table** :
  - Bouton suppression en fin de ligne de table (`TableList`) avec confirmation.
  - Backend Rust : `delete_table` dans `src-tauri/src/influxdb/client.rs` via `DELETE /api/v3/configure/table?db=...&table=...`.
  - Commande Tauri `delete_table` dans `src-tauri/src/commands/influxdb.rs`, enregistrée dans `src-tauri/src/lib.rs`.
  - Wrapper frontend `influxApi.deleteTable` dans `src/services/tauri.ts`.
- **Ouverture SQL Workbench depuis une BD** :
  - Bouton terminal en fin de ligne BD ; présélectionne la BD dans le workbench et bascule la vue vers SQL.
- **Ouverture SQL Workbench depuis une table** :
  - Bouton terminal en fin de ligne table ; présélectionne BD + table dans le workbench et bascule la vue vers SQL.

### 5. SQL Workbench - sélection automatique BD/table
- `src/stores/sqlWorkbench.ts` : ajout `tableByConnection`, `setTable`, `openInWorkbench(connectionId, db, table?)`.
- `SqlWorkbench` restaure la table stockée si présente dans la BD chargée, sinon fallback première table.
- `App.tsx` passe `onOpenWorkbench={() => setView("sql")}` à `DatabaseExplorer`.

### 6. GitLab CI
- Ajout de `.gitlab-ci.yml` inspiré des workflows GitHub (`build-web`, `build-linux`, `build-windows`, `release`).
- Jobs : `build_web`, `build_linux`, `build_windows`, `publish_release` avec artifacts, règles branches/tags/web, cache npm/cargo.
- Notes incluses pour adaptation runner Windows et publication d’assets release.

## Fichiers principaux
- `src/components/database/DatabaseExplorer.tsx`
- `src/components/database/TableList.tsx`
- `src/components/query/SqlWorkbench.tsx`
- `src/stores/sqlWorkbench.ts`
- `src/stores/settings.ts`
- `src/App.tsx`
- `src/index.css`
- `src/services/tauri.ts`
- `src/i18n/en.ts`
- `src/i18n/fr.ts`
- `src-tauri/src/influxdb/client.rs`
- `src-tauri/src/commands/influxdb.rs`
- `src-tauri/src/lib.rs`
- `.gitlab-ci.yml`

## Validation
- `npm run build` ✅
- `cargo check --manifest-path src-tauri/Cargo.toml` ✅
- Validation YAML `.gitlab-ci.yml` via Python `yaml.safe_load` ✅

## Limites / notes
- Le SQL Workbench exécute toujours via `/api/v3/query_sql` ; le template WRITE LP est fourni, mais l’envoi réel line protocol nécessiterait une commande dédiée `POST /api/v3/write_lp`.
- Support effectif SQL `DELETE`/`UPDATE` dépend de la version/config InfluxDB 3 Core ; templates fournis à titre de guidance.
- Suppression de table câblée sur l’API v3 configure, non vérifiée en runtime faute d’instance InfluxDB 3 Core authentifiée accessible.
- Les runners GitLab Windows doivent être adaptés aux tags/environnement réels.
