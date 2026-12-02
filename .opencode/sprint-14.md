# Sprint 14 - Actions réalisées (02/12/2026)

## Objectif
Ajouter l'export des données InfluxDB 3 Core dans un fichier choisi par l'utilisateur, d'abord depuis l'explorateur de bases, puis depuis les résultats du SQL Workbench, avec choix du format, des colonnes, des options et de la compatibilité SQL (PostgreSQL / MySQL / SQLite).

## Réalisations

### 1. Export d'une table (Database Explorer)
- Ajout d'un bouton **Download** sur chaque ligne de table dans `TableList` (`onExport`).
- Création de `ExportModal` : popup de configuration avec format de sortie, colonnes à exporter (chargées via `get_table_columns`), filtre `WHERE`, limite de lignes, en-tête et emplacement de sortie.
- Choix de l'emplacement via le **dialogue natif d'enregistrement** (`save()` du plugin Tauri dialog) ou saisie manuelle d'un chemin.
- Le bouton d'export est désactivé si aucune colonne n'est sélectionnée ou si le fichier de destination n'est pas choisi.

### 2. Backend dédié à l'export
- Nouveau module `src-tauri/src/influxdb/export.rs` : construction du `SELECT` (identifiants quotés, filtre validé sans instructions empilées ni commentaires SQL) et sérialisation des lignes.
- Nouveau modèle `src-tauri/src/models/export.rs` (`ExportResult` : chemin, nombre de lignes, octets).
- Nouvelle commande `export_table` dans `src-tauri/src/commands/influxdb.rs` : interroge InfluxDB via `/api/v3/query_sql`, sérialise puis écrit le fichier avec `tokio::fs`.
- Helper commun `write_export_file` factorisé entre les commandes d'export.
- Dépendances ajoutées : `@tauri-apps/plugin-dialog` (npm) et `tauri-plugin-dialog` (Rust) ; plugin enregistré dans `lib.rs` et permission `dialog:allow-save` ajoutée dans `capabilities/default.json`.
- Wrapper `influxApi.exportTable` dans `src/services/tauri.ts` avec journalisation debug (token masqué).

### 3. Export des résultats du SQL Workbench
- Généralisation du modal en `ExportModal` avec une source discriminée : `table` (explorateur) ou `query` (résultat affiché).
- Ajout d'un bouton d'export dans l'en-tête du panneau **Results**.
- Nouvelle commande `export_rows` : sérialise les lignes **déjà chargées** dans la grille, sans relancer la requête. Le fichier contient donc exactement le résultat affiché.
- `QueryResult` conserve la requête exécutée ; la popup affiche un aperçu en lecture seule de cette requête (le filtre `WHERE` est remplacé par cet aperçu en mode requête, le filtre étant déjà dans la SQL).
- Limite par défaut = nombre de lignes du résultat ; nom de table cible = table sélectionnée dans le Workbench ou `query_result`.
- Correction du contrat IPC : les arguments Rust `snake_case` sont exposés en **camelCase** par Tauri 2. Les clés `include_header` envoyées par le frontend ont été remplacées par `includeHeader` dans `export_table` et `export_rows`.

### 4. Séparateur CSV configurable
- Liste « Virgule (,) / Point-virgule (;) » placée sur la même ligne que « Inclure la ligne d'en-tête (CSV/TSV) ».
- Valeur par défaut : `;` si le WebView tourne sous Windows (détection via `navigator.userAgent`), `,` sinon.
- `parse_delimiter` côté Rust valide la valeur ; la clé IPC est `csvDelimiter`. L'échappement des champs suit le séparateur retenu.

### 5. Format SQL (CREATE + INSERT / UPDATE / REPLACE)
- Ajout de `sql` aux formats d'export et de `SqlStatement` (`insert`, `update`, `replace`) avec `SqlExportConfig`.
- Script généré : en-tête `-- Exported from InfluxDB 3 Core`, `CREATE TABLE` avec types SQL portables, puis les instructions choisies.
- Mapping des types InfluxDB : `utf8 → VARCHAR(255)`, `int64 → BIGINT`, `uint64 → DECIMAL(20,0)`, `float64 → DOUBLE PRECISION`, `bool → BOOLEAN`, `time → TIMESTAMP`. Types déduits des valeurs quand la déclaration est absente (mode résultat de requête).
- Littéraux SQL échappés (`'` → `''`), `NULL` / `TRUE` / `FALSE` standards, identifiants quotés.
- **UPDATE** : une instruction par ligne avec `SET ... WHERE <colonne clé> = ...`. Une liste « Colonne clé (WHERE) » apparaît dans le modal, initialisée sur `time` si présente sinon sur la première colonne. Sans clé, l'export est refusé côté UI et côté Rust.
- **REPLACE INTO** : conservé pour MySQL/SQLite, traduit en `INSERT ... ON CONFLICT (clé) DO UPDATE SET ... = EXCLUDED...` pour PostgreSQL (la colonne clé est alors également demandée).

### 6. Compatibilité dialecte SQL
- Sélecteur « Dialecte SQL » : **PostgreSQL** (par défaut), **MySQL**, **SQLite**, placé à côté du type d'instruction.
- MySQL : identifiants entre backticks (`` `...` ``) et colonnes `time` en `VARCHAR(255)` (MySQL ne parse pas les valeurs RFC3339 dans un `TIMESTAMP`).
- PostgreSQL / SQLite : identifiants entre guillemets doubles.
- Clé IPC `sqlDialect` ; `SqlDialect::parse` valide la valeur côté Rust.

### 7. Interface, i18n et styles
- Nouvelles clés `export.*` dans `src/i18n/en.ts` et `src/i18n/fr.ts` (format, colonnes, séparateur, instruction SQL, dialecte, colonne clé, destination, messages).
- Styles dédiés dans `src/index.css` : modal d'export, grille de colonnes (case à cocher à gauche, nom à droite), aperçu de requête, options CSV/SQL en ligne.

### 8. En-tête de commentaires dans le fichier SQL
- Ajout d'un bloc de commentaires en tête du script SQL : générateur et version d'InfluxAdmin, date d'export (UTC RFC3339), serveur source, base, produit/version/révision InfluxDB (via `GET /ping`), objet source, nombre de lignes, colonnes, dialecte, instruction, filtre, limite et colonne clé.
- L'URL du serveur est **assainie** avant écriture : utilisateur/mot de passe, query string et fragment supprimés afin de ne jamais exposer de credentials ni de token dans le fichier exporté.
- Les métadonnées serveur sont récupérées par le modal via `serverInfo` et transmises aux deux commandes d'export ; l'en-tête est généré dans `influxdb/export.rs` avec `chrono::Utc`.

## Fichiers principaux
- `src/components/database/ExportModal.tsx` (nouveau)
- `src/components/database/TableList.tsx`
- `src/components/database/DatabaseExplorer.tsx`
- `src/components/query/SqlWorkbench.tsx`
- `src/services/tauri.ts`
- `src/i18n/en.ts`, `src/i18n/fr.ts`
- `src/index.css`
- `src-tauri/src/influxdb/export.rs` (nouveau)
- `src-tauri/src/influxdb/mod.rs`
- `src-tauri/src/models/export.rs` (nouveau), `src-tauri/src/models/mod.rs`
- `src-tauri/src/commands/influxdb.rs`
- `src-tauri/src/lib.rs`
- `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`
- `src-tauri/capabilities/default.json`
- `package.json`, `package-lock.json`

## Validation
- `npm run build` ✅
- `cargo check --manifest-path src-tauri/Cargo.toml` ✅
- `cargo test --manifest-path src-tauri/Cargo.toml --lib` ✅ — 15 tests passés, dont 10 nouveaux tests d'export (SELECT quoté, filtre injecté rejeté, CSV virgule/point-virgule, INSERT SQL, UPDATE avec clé, UPDATE sans clé refusé, en-tête et assainissement de l'URL, backticks MySQL, `ON CONFLICT` PostgreSQL)

## Limites / notes
- Validation par compilation et tests unitaires uniquement : aucun parcours d'export n'a pu être vérifié en exécution réelle faute d'instance InfluxDB 3 Core authentifiée.
- Le dialogue natif `save()` ne fonctionne que dans l'application Tauri (`npm run tauri:dev`) ; dans `npm run dev` (navigateur), il faut saisir le chemin manuellement.
- `REPLACE INTO` n'est pas du SQL ANSI : syntaxe MySQL/SQLite; traduction `ON CONFLICT` pour PostgreSQL.
- L'export du résultat du Workbench transmet les lignes au backend via IPC : pour un très gros résultat, le volume échangé peut devenir important.
- Deux tests nouvellement écrits ont d'abord échoué sur des attentes incorrectes (virgule non échappée avec séparateur `;`, types de colonnes mal alignés) ; les attentes ont été corrigées, pas la logique d'export.
- L'ajout de `tauri-plugin-dialog` a provoqué la résolution de versions Tauri plus récentes dans `Cargo.lock` (2.12.5 → 2.13.0), compatibles semver.
