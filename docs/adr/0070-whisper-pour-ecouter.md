# 0070. Whisper pour écouter la personne, local ou chez OpenAI, au choix

- Statut : acceptée
- Date : 2026-12-17
- Complète : ADR 0009 (commandes vocales), ADR 0012 (mains libres), ADR 0039 (qui lit à voix haute)

## Contexte

La reconnaissance vocale est celle du navigateur (Web Speech API). À l'usage, la personne trouve
qu'elle comprend mal ses mots : les noms d'agents (« Theme-son », « cadran ») et les mots
techniques (« worktree », « build ») sont écorchés. Elle ne marche bien que dans Chrome et Edge,
et Chrome envoie le son à Google. La roadmap prévoyait Whisper (§5 « Voix, suite »).

Deux Whisper sont à portée sans nouvelle dépendance, avec la même API (celle d'OpenAI,
`POST /v1/audio/transcriptions`) :

- le service de voix de la pile Docker (Speaches, ADR 0037), qui sait déjà faire tourner
  faster-whisper en local ;
- l'API d'OpenAI, avec la clé que la personne a déjà pu donner pour la voix (ADR 0039).

## Décision

**Trois façons d'écouter, choisies dans Réglages > Voix** (« Qui écoute ta voix »), enregistrées
dans `reglages.json` (`listenEngine`) :

- **Navigateur** : par défaut, rien ne change pour qui ne choisit rien.
- **Whisper local** : le service de voix donné par `POLYAGENT_VOIX_URL`, modèle
  `Systran/faster-whisper-small` (changeable par `POLYAGENT_ECOUTE_MODELE`), téléchargé par le
  service à la première phrase. Gratuit, la voix ne quitte pas la machine.
- **Whisper d'OpenAI** : modèle `gpt-4o-transcribe`, avec la clé de Réglages > Voix. Payant au
  volume ; le son des phrases part chez OpenAI. Retirer la clé remet le navigateur.

**La page enregistre, le serveur transcrit.** Avec Whisper, la page enregistre la phrase
(`MediaRecorder`) et l'envoie à `POST /api/voice/transcribe` ; le serveur la passe au Whisper
choisi et renvoie le texte, qui suit ensuite le même chemin qu'avant (`POST /api/voice`). La page
ne parle jamais au service ni à OpenAI : la clé reste sur le serveur. Un enregistrement de plus de
10 Mo est refusé ; il s'arrête de lui-même après une minute.

**Les mots à attendre.** Le serveur donne à Whisper une invite (`prompt`) : les noms des agents
du projet, puis le vocabulaire de l'IDE (Polyagent, chef de projet, fusionne, build, branche…).
C'est ce qui corrige le plus les noms propres.

**Mêmes gestes.** Appui maintenu (bouton ou barre d'espace) : la phrase part au relâchement.
Appui bref (mains libres) : elle part après 1,3 s de silence, mesuré au volume du micro. Les mots
ne s'affichent pas pendant qu'on parle : Whisper entend la phrase entière, ce qui le rend plus
juste ; la page affiche « Transcription… » le temps de la réponse.

**« Dis Polyagent » reste au navigateur.** Whisper n'écoute pas en continu : le mot d'éveil
demande la reconnaissance du navigateur, même quand Whisper transcrit les phrases. Un mot
d'éveil local reste à faire (issue #3).

## Conséquences

- La voix marche aussi dans Firefox, dès que Whisper est choisi (sauf « Dis Polyagent »).
- Une phrase prend plus de temps : environ 3 s avec Whisper local sur un processeur (essai du
  17 décembre 2026, modèle `small`), la première bien plus (téléchargement du modèle, environ
  30 s). OpenAI est plus rapide et plus juste, mais payant.
- Essai réel du 17 décembre 2026 (phrases dites par Piper, transcrites par le Whisper local) :
  « Réveille le chef de projet et mets cadran en veille » est rendu exactement ; « Theme-son »
  devient « Simpson » et « point ts » devient « .toss ». Le modèle `small` reste imparfait sur
  les noms inventés : `POLYAGENT_ECOUTE_MODELE=Systran/faster-whisper-medium` est plus juste,
  plus lent.
- Non testé : l'enregistrement par le micro dans un vrai navigateur (pas de micro dans les tests),
  et Whisper d'OpenAI avec une vraie clé.
