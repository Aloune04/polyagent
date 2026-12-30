# 0074. Guider la première installation et la création d’un projet

- Statut : acceptée
- Date : 2026-12-23
- Complète les ADR 0059, 0060, 0062, 0065, 0069 et 0072.

## Contexte

Une personne qui découvre Polyagent doit pouvoir connecter ses outils, décrire son idée et
choisir comment la suivre sans parcourir les onglets des réglages.

## Décision

Au premier accueil, l’absence du fichier de réglages déclenche la configuration guidée.
L’indicateur de première installation reste actif pendant la détection des IA et les premières
sauvegardes. « Terminer » et « Configurer plus tard » le désactivent pour toute l’installation.
Les installations existantes peuvent ouvrir le même parcours à la demande.
Sur l’écran d’accueil, ce parcours s’appelle « Démarrage guidé » (24 décembre 2026) : une fois les
outils connectés, il enchaîne sur la création du projet. Dans les réglages d’un projet ouvert, où
il ne fait que configurer, il garde le nom « Configuration guidée ». Depuis la même date, il ne
s’ouvre plus tout seul : au premier accueil, son bouton est mis en avant et la personne le choisit.

Les connexions sont communes aux projets. L’assistant réutilise « Mes IA », le trousseau et
les accès GitHub et Jira. Il vérifie le nouveau compte Jira avant de remplacer l’ancien.
Le dossier, le suivi proposé et l’usage du directeur à la voix sont des préférences globales.

« Nouveau projet » et « Lancer le projet » sur une idée ouvrent le second assistant. Il crée
le dépôt dans un nouvel onglet après confirmation et conserve l’idée dans `docs/idee.md`.
Les équipes, le lien Jira éventuel, la restriction d’IA et la décision sur le tableau restent
dans l’état du projet. Le chef reçoit l’objectif et le mode de suivi déjà choisis.

Le parcours guidé remplace les questions du directeur pour ce projet. La case
« Lancer le chef de projet et le directeur » est cochée par défaut quand une IA est prête (choix du
23 décembre 2026, après un premier essai) et le récapitulatif dit que ce lancement consomme
l’abonnement ou le crédit IA. Si elle reste cochée,
le chef démarre et le directeur reçoit le nom du projet et la mission confiée au chef. Ce message
réveille le directeur en veille. Les autres agents de la Direction restent en veille. Le même
choix est proposé après une création sans IA. Dans la Direction, Codex ne reprend sa dernière
conversation que si elle a commencé depuis la sélection du même dossier de projet.
La création rapide, le tableau blanc, le POC et le lancement par les
outils du directeur restent disponibles.

## Conséquences

Un projet peut commencer sans IA, sans GitHub et sans Jira. Le mode « Sans tableau » suit
l’ADR 0072 et laisse le tableau accessible. Choisir Jira relie un projet existant, sans créer
de projet distant ni activer les écritures automatiques.
