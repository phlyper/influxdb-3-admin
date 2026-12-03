# Flatpak (expérimental)

Cette recette produit un bundle Flatpak **à partir d'un binaire Tauri déjà compilé sur l'hôte**. Elle n'est pas encore prête pour Flathub : les dépendances npm/cargo ne sont pas déclarées comme sources vendées et rien n'a été testé dans un vrai environnement Flatpak.

## Construire localement

Prérequis : `flatpak`, `flatpak-builder`, le runtime et le SDK GNOME 51 depuis Flathub.

```sh
# 1. Dépendances système classiques (voir readme.md)
npm ci
npm run build
cargo build --release --manifest-path src-tauri/Cargo.toml

# 2. Préparer le staging attendu par le manifeste
mkdir -p flatpak/staging
cp src-tauri/target/release/influxadmin flatpak/staging/
cp flatpak/io.influxadmin.desktop.desktop flatpak/staging/
cp flatpak/io.influxadmin.desktop.metainfo.xml flatpak/staging/
cp src-tauri/icons/128x128.png flatpak/staging/influxadmin.png

# 3. Runtime et SDK
flatpak remote-add --if-not-exists flathub https://flathub.org/repo/flathub.flatpakrepo
flatpak install -y flathub org.gnome.Platform//51 org.gnome.Sdk//51

# 4. Build et bundle
flatpak-builder --repo=flatpak/repo --force-clean flatpak/build flatpak/io.influxadmin.desktop.yml
flatpak build-bundle flatpak/repo io.influxadmin.desktop.flatpak io.influxadmin.desktop

# 5. Installation locale
flatpak install --user io.influxadmin.desktop.flatpak
flatpak run io.influxadmin.desktop
```

## Permissions demandées (`finish-args`)

| Permission | Raison |
|---|---|
| `--share=network` | Accès HTTP/HTTPS aux serveurs InfluxDB |
| `--socket=wayland`, `--socket=fallback-x11`, `--share=ipc`, `--device=dri` | Interface GTK/WebKitGTK |
| `--filesystem=home` | Choix du fichier de destination des exports |
| `--socket=dbus-session-bus`, `--talk-name=org.freedesktop.secrets` | Trousseau système (tokens, mots de passe SSH) |
| `--socket=ssh-auth`, `--filesystem=~/.ssh:ro` | Agent SSH et clés/`known_hosts` |

## Limites connues

- **Tunnels SSH** : l'application lance le binaire système `ssh`. Dans le sandbox Flatpak, ce binaire n'est pas visible (seul l'agent est exposé via `ssh-auth`). Il faudra empaqueter `openssh-client` comme module du manifeste puis valider le mécanisme `SSH_ASKPASS`, qui relance le binaire de l'application.
- Le binaire est compilé contre les bibliothèques de l'hôte (Ubuntu 24.04) et exécuté contre le runtime GNOME 51 : compatibilité ascendante probable, mais à vérifier en conditions réelles.
- Certaines applications WebKitGTK sous Flatpak doivent ajuster le sandbox propre à WebKit si le rendu échoue ; à tester.
- Pour une soumission Flathub, remplacer la source `dir` par une source `git` avec commit épinglé et vendre les dépendances npm/cargo (`cargo vendor`, cache npm) afin que le build fonctionne sans réseau.
- Un Flatpak ne couvre que `linux/amd64` et `linux/arm64` ; `linux/386` et `linux/arm` restent couverts par les DEB.
