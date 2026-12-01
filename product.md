# Fiche produit — InfluxAdmin

**Version :** 0.8.0  
**Type :** Application desktop (Tauri 2) pour l’administration d’InfluxDB 3 Core  
**Plateformes :** Windows, Linux (Debian/Ubuntu, Fedora/RHEL, AppImage), macOS (bundle `dmg`)  
**Identifiant :** `io.influxadmin.desktop`

<p style="text-align: center">![Logo InfluxAdmin](influxadmin-logo.svg)</p>

---

## 1. Présentation

InfluxAdmin est un outil d’administration desktop inspiré de pgAdmin, DBeaver et DataGrip, dédié à **InfluxDB 3 Core**. Il permet de gérer plusieurs serveurs (en direct ou via un tunnel SSH), d’explorer les bases et les tables, d’exécuter des requêtes SQL, de superviser l’état du serveur et de régler les préférences de l’interface.

L’application ne possède pas de serveur backend distant : toutes les communications avec InfluxDB passent par des commandes Rust exposées via Tauri IPC. Le frontend React n’accède jamais directement au réseau ni aux secrets.

### Public cible

- Administrateurs et développeurs utilisant InfluxDB 3 Core.
- Utilisateurs devant administrer plusieurs instances (locales, distantes, derrière SSH).
- Personnes souhaitant un outil de requêtage et de diagnostic sans passer par la ligne de commande.

<p style="text-align: center">![InfluxAdmin](influxadmin-product.svg)</p>

---

## 2. Fonctionnalités

### 2.1 Gestion des connexions

- **Connexion directe** à une URL InfluxDB (`http://` ou `https://`) avec token API.
- **Connexion via tunnel SSH** : hôte/port/utilisateur, clé privée ou agent SSH, ou authentification par mot de passe, hôte/port distants InfluxDB, port local du tunnel.
- **Type de package** paramétrable pour chaque profil : `Core`, `Enterprise` ou `Cloud` (métadonnée de profil).
- **Test de connexion** (`/health` + requête authentifiée) avant l’ouverture d’une session.
- **Sauvegarde sans test** : un profil peut être enregistré et apparaître dans la barre latérale sans session active.
- **Édition et suppression** des profils ; modification d’un profil actif entraînant la fermeture de la session si les paramètres de connexion changent.
- **Multi-serveurs** : plusieurs profils actifs simultanément, avec sessions et tunnels séparés.
- Les profils sont stockés dans une base SQLite locale ; les **tokens et mots de passe SSH ne sont jamais stockés en clair** dans cette base (voir § 5).

### 2.2 Explorateur de bases de données

- Liste des bases via `GET /api/v3/configure/database`.
- Création et suppression de bases.
- Liste des tables (`SHOW TABLES`), avec option **System** pour afficher ou masquer les tables système.
- Visualisation de la structure d’une table (colonnes et types via `information_schema.columns`).
- Création de table et ajout de colonnes : opérations **additives uniquement**, conformément aux limites d’InfluxDB 3 Core (`PATCH /api/v3/configure/table`). Le renommage, le changement de type et la suppression de colonnes sont désactivés.
- Suppression de table.
- Ouvrir une base ou une table directement dans le SQL Workbench avec la sélection pré-remplie.
- La dernière base, la dernière table et l’état du filtre **System** sont conservés par connexion.

### 2.3 SQL Workbench

- Éditeur SQL avec **autocomplétion** : mots-clés SQL, tables et colonnes de la base sélectionnée (`Tab`/`Entrée` pour accepter).
- Exécution par le bouton **Run** ou par **Ctrl+Entrée**.
- Résultats affichés sous forme de grille (JSONL), avec durée d’exécution et nombre de lignes.
- Sélecteur de base ; sélection de table pour les modèles de requêtes.
- **Modèles** : `SELECT *`, `SELECT cols`, `WRITE LP`, `UPDATE`, `DELETE` :
  - les écritures passent par le **line protocol** (`POST /api/v3/write_lp`) ;
  - `INSERT/UPDATE/DELETE` en SQL sont refusés avec un message explicite, car le DML SQL n’est pas pris en charge par `/api/v3/query_sql`.
- Filtre global **System** pour les tables système dans la liste et l’autocomplétion.
- **Boutons de disposition** : vertical (requête au-dessus, résultats en dessous) ou horizontal (côte à côte).
- **Option de casse des en-têtes** du tableau de résultats : majuscules, minuscules ou format par défaut (casse renvoyée par la requête). Le rendu est piloté par les classes CSS `.workbench-table.headers-* th`.
- Le contenu SQL, la base et la table sont conservés par connexion ; la disposition et la casse sont conservées dans les préférences globales.

### 2.4 Supervision (Monitoring)

- État de santé (`GET /health`) et informations serveur (`GET /ping`).
- Nombre de bases, de tables utilisateur et système, de colonnes (`information_schema.columns`).
- Nombre de fichiers Parquet (`system.parquet_files`).
- Requêtes récentes (temps, requête, phase, durée) via `system.queries`.
- Métriques Prometheus/OpenMetrics (`GET /metrics`).
- Actualisation manuelle ou automatique.

### 2.5 Interface et préférences

- Thème sombre, barre latérale rétractable (état persisté).
- Interface **anglaise / française**, modifiable dans les paramètres.
- Fenêtre principale ouverte **maximisée** au démarrage.
- Paramètres persistés dans le stockage local (`influxadmin-settings`) : langue, barre latérale, disposition du Workbench, casse des en-têtes, mode debug et zone debug.
- **Mode debug** : capture des requêtes SQL et des requêtes/réponses de l’API InfluxDB dans un panneau affichable ; les tokens sont masqués dans les journaux.

---

## 3. Architecture technique

| Couche | Technologie |
| --- | --- |
| Interface | React 19, TypeScript, Vite 6, Zustand, Lucide React, `@rc-component/switch` |
| Desktop | Tauri 2 (`@tauri-apps/api`, `@tauri-apps/cli`) |
| Backend | Rust stable, Tokio, Reqwest, Serde |
| Persistance | SQLite via SQLx (métadonnées uniquement) |
| Secrets | Trousseau système via `keyring` (Windows Credential Manager, Secret Service, Keychain) |
| SSH | Binaire `ssh` du système, avec `SSH_ASKPASS` pour le mot de passe |

Points d’entrée principaux :

- `src/App.tsx` : état global, navigation et sessions.
- `src/services/tauri.ts` et `src/services/ssh.ts` : wrappers IPC (avec journalisation debug côté client).
- `src-tauri/src/commands/` : handlers Tauri (`influxdb.rs`, `connections.rs`, `ssh.rs`).
- `src-tauri/src/influxdb/client.rs` : toutes les requêtes HTTP InfluxDB 3 Core.
- `src-tauri/src/database/` : schéma, migrations et accès SQLite.
- `src-tauri/src/ssh/` : gestion du cycle de vie des tunnels.
- `src-tauri/src/security/` : accès au trousseau système.

---

## 4. Installation

### 4.1 Prérequis

- **Node.js 22** et npm.
- **Rust stable** (avec `rustup`).
- **Tauri 2** et les dépendances système de WebKit/WebView.

Sur Ubuntu/Debian :

```sh
sudo apt update
sudo apt install -y \
  build-essential curl wget file libssl-dev \
  libayatana-appindicator3-dev librsvg2-dev \
  libwebkit2gtk-4.1-dev patchelf pkg-config libsecret-1-dev libxdo-dev
```

Sur Windows : Visual Studio Build Tools (charge de travail « Desktop development with C++ ») et WebView2 Runtime.

### 4.2 Depuis les sources

```sh
git clone <url-du-depot> influx-admin
cd influx-admin

npm ci
npm run tauri:dev          # application complète (Vite + Rust)
```

Le mode `npm run dev` lance uniquement Vite dans le navigateur ; les appels Tauri (`invoke`) n’y fonctionnent pas.

### 4.3 Vérifications

```sh
npm run build
cargo check --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml
```

### 4.4 Paquets installables

```sh
npm run tauri build
```

Les artefacts sont générés dans `src-tauri/target/release/bundle/` :

- Windows : `nsis/` (installateur `.exe`), `msi/`
- Linux : `deb/`, `rpm/`, `appimage/`
- macOS : `dmg/`

Installation, par exemple sur Debian/Ubuntu :

```sh
sudo apt install ./src-tauri/target/release/bundle/deb/influxadmin_0.8.0_amd64.deb
```

Sur Windows, exécuter l’installateur NSIS ou MSI généré.

---

## 5. Sécurité et stockage

- Les tokens InfluxDB sont enregistrés dans le trousseau système sous la référence `connection:<id>`.
- Les mots de passe SSH sont enregistrés sous `ssh-password:<id>`.
- SQLite ne contient que les métadonnées (nom, URL, type de connexion, type de package, drapeaux `has_token` / `has_password`, dates).
- Le champ de token est masqué ; les tokens sont remplacés par `[redacted]` dans les journaux debug.
- Les tunnels SSH utilisent `BatchMode=yes` et `StrictHostKeyChecking=yes` : la clé de l’hôte doit déjà figurer dans `known_hosts`. Le `StrictHostKeyChecking=no` n’est jamais utilisé.
- Les tunnels écoutent uniquement sur `127.0.0.1` et sont arrêtés à la fermeture de l’application.

---

## 6. Déploiement et intégration continue

### GitHub Actions (`.github/workflows/`)

- `build-web.yml` : build frontend et archive ZIP.
- `build-linux.yml` : bundle Linux.
- `build-windows.yml` : bundle Windows.
- `release.yml` : déclenché sur les tags `v*` et les branches `release*` ; construit les bundles desktop et le ZIP web, puis publie une release GitHub avec les artefacts.

### GitLab CI (`.gitlab-ci.yml`)

Pipeline miroir : `build_web`, `build_linux`, `build_windows` (runner taggé `windows`) et `publish_release` pour les tags `v*` / branches `release*`. Les artefacts sont conservés 30 jours (90 jours pour une release).

Les chemins d’artefacts à publier sont ceux de `src-tauri/target/release/bundle/`. Lors d’une mise à jour de version, synchroniser `package.json`, `src-tauri/tauri.conf.json` et les éventuels noms d’artefacts attendus par la CI.

---

## 7. Utilisation

1. **Lancer l’application** : ouvrir l’installateur ou exécuter le binaire ; la fenêtre s’ouvre maximisée.
2. **Créer une connexion** : « New connection », saisir un nom, choisir le type de package (`Core` par défaut), puis :
   - *Direct Connection* : URL et token, puis **Connect to InfluxDB** ou **Save** ;
   - *SSH Tunnel* : paramètres SSH, authentification, destination InfluxDB et token, puis **Connect SSH** ou **Save**.
3. **Éditer une connexion** : bouton « Edit » dans la barre latérale ; modifier les champs puis enregistrer.
4. **Explorer** : ouvrir un profil, aller dans *Database Explorer*, sélectionner une base, une table, consulter sa structure, créer/supprimer des objets ou ouvrir la sélection dans le Workbench.
5. **Requêter** : *SQL Workbench*, choisir la base, écrire ou insérer un modèle, exécuter avec `Ctrl+Enter`. Basculer la disposition avec les deux boutons d’en-tête et choisir la casse des titres dans la zone Résultats.
6. **Superviser** : *Monitoring* pour la santé, les volumes de tables/colonnes/Parquet, les requêtes récentes et les métriques.
7. **Diagnostiquer** : *Settings* → activer le **mode debug** pour enregistrer les appels, puis afficher la **zone debug** ; utiliser « Clear » pour vider le journal.
8. **Personnaliser** : *Settings* → langue, disposition du Workbench, casse des en-têtes, barre latérale.

---

## 8. Limites connues

- Cible exclusive : **InfluxDB 3 Core** ; les API InfluxDB 1.x/2.x ne sont pas prises en charge.
- Le DML SQL (`INSERT`, `UPDATE`, `DELETE`) n’est pas exécutable via `/api/v3/query_sql` ; les écritures utilisent le line protocol.
- Les modifications de schéma sont additives ; renommage, changement de type et suppression de colonnes ne sont pas disponibles.
- Aucun endpoint d’arrêt/démarrage du serveur InfluxDB n’existe : le monitoring est **lecture seule**.
- L’authentification SSH par mot de passe prend uniquement en charge password et keyboard-interactive ; les codes à usage unique ne sont pas gérés.
- L’historique des requêtes, l’export des résultats, l’administration des tokens et la configuration serveur ne sont pas implémentés.
- Certaines vues (formulaires de connexion, explorateur, monitoring) utilisent encore des libellés codés en anglais ; seules une partie des chaînes sont traduites EN/FR. Les paquets `i18next` / `react-i18next` sont installés mais non branchés (couche i18n maison).
- Tests automatisés : 5 tests Rust (base de données et tunnels SSH) ; aucun test frontend n’est présent dans le dépôt. Les parcours nécessitant un serveur InfluxDB 3 Core authentifié ou un serveur SSH avec mot de passe n’ont pas pu être vérifiés en exécution réelle dans le cadre de ces améliorations.


ajouter ce projet au cette liste https://github.com/mark-rushakoff/awesome-influxdb
