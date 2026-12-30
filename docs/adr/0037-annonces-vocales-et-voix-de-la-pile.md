# 0037. Annonces vocales, et une voix qui vit dans la pile Docker

- Statut : acceptée
- Date : 2026-11-11

## Contexte

La personne veut que Polyagent lui parle de lui-même quand quelque chose arrive : « L'agent Alice a
rendu compte de son travail », « Le chef de projet de Facturation te fait un rapport », « … te
pose une question ». Aujourd'hui, la voix ne fait que lire la réponse à une commande vocale
(ADR 0009), avec la voix du navigateur.

Polyagent doit aussi pouvoir être livré en un seul bloc Docker, sur un poste comme sur un
serveur : le serveur n'y a ni micro ni haut-parleurs. Ils sont toujours chez la personne, donc
dans son navigateur.

## Décision

- **Qui décide quoi dire** : le serveur. L'orchestrateur et l'hôte émettent un événement
  `announce` (texte court, priorité `low`, `normal` ou `high`) à l'arrivée d'un compte rendu de
  membre, d'un rapport de chef de projet au directeur, d'une question ou d'une demande qui attend la
  personne, ou d'un projet à l'arrêt. Les phrases sont fixes : sans IA, donc gratuites et immédiates.
  L'événement part à toutes les pages par la connexion d'événements qui existe déjà.
- **Qui parle** : le navigateur, qui lit les annonces une par une, les questions d'abord, sans
  répéter la même phrase dans les 10 secondes, et sans rien dire pendant que la personne parle.
  Réglage « Annonces vocales » dans le panneau de commande vocale, éteint par défaut, retenu dans le
  navigateur.
- **Avec quelle voix** : un moteur interchangeable. Sans service de voix, la voix du navigateur
  (Web Speech), comme avant. Avec `POLYAGENT_VOIX_URL`, la voix de la pile : Piper (voix française
  `fr_FR-siwis-medium` par défaut, `POLYAGENT_VOIX_MODELE` pour une autre) derrière Speaches, un
  serveur à l'API d'OpenAI. Le navigateur ne parle jamais à ce service : il demande le son à
  Polyagent (`POST /api/voice/speak`, `GET /api/voice/status`), qui le garde dans un petit cache. Le
  service reste donc privé dans le réseau Docker. S'il ne répond pas, le navigateur lit lui-même :
  aucune annonce n'est perdue.
- **Docker** : un service facultatif `voix` (profil `voix`) dans `docker-compose.yml`, avec un
  volume pour le modèle.

## Pourquoi Piper et pas Whisper pour l'instant

L'essai fait sur un portable de 2018 (i7-8750H, Docker sous WSL, 4 Go) donne : Piper dit une phrase
en 0,2 à 0,5 s, 8 à 12 fois plus vite que la parole. Whisper met 3 s (`base`) à 9 s (`small`) pour
une phrase de 3 s, et se trompe de 23 % à 17 % des mots : pas assez fluide pour une conversation.
La reconnaissance reste donc celle du navigateur ; Whisper (ou `whisper.cpp`) pourra la remplacer
sur une machine plus rapide, derrière la même idée de moteur interchangeable. Kokoro (0,5 fois la
vitesse de la parole) est écarté.

## Conséquences

- Les annonces marchent partout où la page est ouverte, dans Docker comme en local, et avec la
  voix du navigateur si la pile n'a pas de voix.
- Une annonce lue ne se réécoute pas : elle ne remplace ni le journal ni le terminal du directeur.
- Le moteur Piper est sous licence GPL-3.0, utilisé comme service séparé appelé par HTTP. Chaque
  voix a sa licence : `fr_FR-siwis-medium` est en CC BY 4.0 (attribution requise). À vérifier avant
  de vendre une installation.
- Écouter la personne en continu, et la voix propre du directeur (outil « parler »), restent à
  faire.
