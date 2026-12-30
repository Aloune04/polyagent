# 0071. Par défaut, la voix parle au directeur

- Statut : acceptée
- Date : 2026-12-17
- Complète : ADR 0009 (commandes vocales par règles), ADR 0070 (Whisper)

## Contexte

Premier essai de Whisper avec la vraie voix de la personne (17 décembre 2026). Whisper transcrit
bien les phrases libres (« Que penses-tu de ce projet ? »), mais l'interpréteur par règles
(ADR 0009) ne comprend qu'une liste de commandes et répond « Je n'ai pas compris ». Il échoue
aussi dès que Whisper déforme une tournure (« On est l'agent, thème, son » pour « Où en est
l'agent Theme-son ? »).

La personne demande : « par défaut, on ne pourrait pas s'adresser qu'au directeur ? ». C'est
déjà le principe de Polyagent : un seul interlocuteur, qui relaie (vision, démo vidéo). Le
directeur est une IA : il comprend les phrases libres, rattrape les erreurs de transcription,
agit avec ses outils et sait parler à voix haute (outil `parler`, ADR 0037).

## Décision

**Ce que la personne dit va au directeur, par défaut.** Le texte (dit ou écrit dans le panneau
vocal) part dans le terminal du directeur, comme un compte rendu :
`[Polyagent · Voix] La personne te dit à voix haute (elle regarde le projet « … ») : « … »`,
avec la consigne de répondre par `parler`. La page affiche « Transmis au directeur. » sans le
lire : c'est le directeur qui répond, avec ses mots.

**Les commandes rapides restent :**

- quand le directeur ne tourne pas (pas d'onglet Direction, ou pas de directeur dedans) ;
- quand la phrase commence par « commande » (« Commande : fusionne cadran ») ;
- pour le « oui » ou le « non » qui confirme une commande rapide en attente ;
- quand la personne décoche « Ce que je dis va au directeur » (Réglages > Voix ; enregistré
  dans `reglages.json` comme `voiceDirector: false`, absent par défaut).

**Une conversation.** Pendant 10 minutes après une phrase dite au directeur, ce qu'il dit avec
`parler` porte `conversation: true` : la page le lit même si « Annonces vocales » est décoché, et
une question (`attendre_reponse`) ouvre le micro même si « Écouter ma réponse » est décoché. La
réponse de la personne va directement au directeur, comme avant.

**La fiche du directeur** lui dit de toujours répondre à ces messages avec `parler`, en une ou
deux phrases, avec `attendre_reponse` quand il attend une réponse, et de deviner les noms
déformés par la transcription.

**Des infobulles** expliquent chaque option du panneau vocal (« Dis Polyagent », « Réponse
parlée », « Annonces vocales », « Écouter ma réponse ») et le nouveau réglage : un « ⓘ » montre
qu'il y en a une. La personne ne savait pas à quoi elles servaient.

## Conséquences

- Chaque phrase coûte quelques jetons au directeur, et sa réponse prend quelques secondes ; les
  commandes rapides restent instantanées et gratuites avec « commande ».
- Le directeur reçoit la phrase quand il est libre (comme les comptes rendus) : s'il travaille
  déjà, la réponse attend.
- Sans directeur, rien ne change par rapport à avant.
- Non testé : une vraie conversation avec un vrai directeur Claude (les tests utilisent une
  fausse IA).
