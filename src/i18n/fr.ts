import type en from "./en";

const fr: Record<keyof typeof en, string> = {
  "app.name": "InfluxAdmin",
  "sidebar.connections": "CONNEXIONS",
  "sidebar.newConnection": "Nouvelle connexion",
  "sidebar.loadingConnections": "Chargement des connexions...",
  "sidebar.noConnections": "Aucune connexion enregistrée",
  "sidebar.noToken": "aucun jeton enregistré",
  "sidebar.edit": "Modifier",
  "sidebar.delete": "Supprimer",
  "sidebar.explorer": "Explorateur de bases",
  "sidebar.monitoring": "Supervision",
  "sidebar.sql": "Atelier SQL",
  "sidebar.settings": "Paramètres",
  "sidebar.collapse": "Réduire la barre latérale",
  "sidebar.expand": "Étendre la barre latérale",

  "header.dashboard": "Tableau de bord",
  "header.adminSubtitle": "Administration InfluxDB 3 Core",
  "header.connected": "Connecté",
  "header.disconnect": "Déconnecter",
  "header.tab.dashboard": "Tableau de bord",
  "header.tab.explorer": "Explorateur",
  "header.tab.monitoring": "Supervision",
  "header.tab.sql": "SQL",

  "common.dismiss": "Fermer",
  "common.refresh": "Actualiser",
  "common.cancel": "Annuler",
  "common.loading": "Chargement...",
  "common.comingSoon": "Bientôt disponible",

  "connection.nameLabel": "Nom de la connexion",
  "connection.namePlaceholder": "Mon serveur InfluxDB",

  "dashboard.welcome": "Bienvenue dans InfluxAdmin",
  "dashboard.connectedTo": "Connecté à {url}",
  "dashboard.ssh": "Tunnel SSH",
  "dashboard.direct": "Connexion directe",
  "dashboard.databases": "Bases de données",
  "dashboard.databasesDesc": "Explorer les bases, tables et schémas",
  "dashboard.sql": "Atelier SQL",
  "dashboard.sqlDesc": "Exécuter des requêtes SQL avec autocomplétion et grille de résultats",
  "dashboard.monitoring": "Supervision",
  "dashboard.monitoringDesc": "Santé du serveur, activité des requêtes et métriques",
  "dashboard.security": "Sécurité",

  "empty.noActive": "Aucune connexion active",
  "empty.newConnection": "Nouvelle connexion",

  "settings.title": "Paramètres",
  "settings.description": "Configurer les préférences de l'application.",
  "settings.language": "Langue",
  "settings.languageDesc": "Choisir la langue de l'interface.",
  "settings.english": "English",
  "settings.french": "Français",

  "workbench.title": "Atelier SQL",
  "workbench.run": "Exécuter",
  "workbench.query": "Requête",
  "workbench.results": "Résultats",
  "workbench.noDb": "Aucune base",
  "workbench.noTable": "Aucune table",
  "workbench.selectDb": "Sélectionnez d'abord une base",
  "workbench.emptyQuery": "La requête SQL est vide",
  "workbench.autocompleteHint": "Autocomplétion : mots-clés SQL, noms de tables et colonnes de la base sélectionnée. Tab/Entrée pour accepter, Ctrl+Entrée pour exécuter.",
  "workbench.runPrompt": "Exécutez une requête pour voir les résultats.",
  "workbench.success": "Requête exécutée avec succès."
};

export default fr;
