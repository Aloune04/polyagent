# 0039. Qui lit à voix haute : le navigateur, Piper ou OpenAI, au choix de la personne

- Statut : acceptée
- Date : 2026-11-11

## Contexte

L'ADR 0037 a fait lire les annonces par un moteur interchangeable : la voix du navigateur, ou la
voix Piper de la pile Docker quand un service de voix est donné par `POLYAGENT_VOIX_URL`. La
personne veut aussi pouvoir choisir « la voix de Claude ou de ChatGPT », et sait que Polyagent
demande déjà une clé d'API pour coder.

Une recherche (11 novembre 2026, sources dans la PR, non vérifiée auprès des éditeurs) donne :

- **Claude** : pas d'API de voix publique trouvée chez Anthropic. Le mode vocal n'existe que dans
  les applications claude.ai ; la dictée `/voice` de Claude Code exige un compte claude.ai et est
  désactivée avec une clé d'API. Rien de tout cela n'est utilisable par Polyagent.
- **ChatGPT** : son mode vocal est dans l'application. En revanche **OpenAI** offre une API de voix
  (`gpt-4o-mini-tts`), facturée sur le compte API à crédits, séparé de l'abonnement ChatGPT.
- Un abonnement (Claude Pro/Max, ChatGPT Plus) et une clé d'API sont deux facturations séparées chez
  les deux éditeurs.

## Décision

Trois moteurs, choisis dans **Réglages > Voix** et enregistrés avec les autres réglages
(`reglages.json`, lisible par son propriétaire seulement) :

- **Navigateur** : gratuit, toujours disponible, sert de repli.
- **Piper** : la voix de la pile, locale, gratuite ; disponible seulement si un service de voix est
  donné. Par défaut quand il existe et que rien n'a été choisi.
- **OpenAI** : la voix de l'API d'OpenAI avec **la clé de la personne**, voix au choix parmi celles
  de l'API (`alloy` par défaut). Choisi seulement si une clé est enregistrée ; retirer la clé
  remet la voix du navigateur.

La clé reste sur le serveur : la page n'a que ses quatre derniers caractères. Le navigateur demande
le son à Polyagent (`POST /api/voice/speak`), qui appelle OpenAI ; seule la phrase à dire part. Un
bouton « Essayer la voix » lit une phrase avec le moteur choisi et dit ce qui ne va pas (clé
refusée, crédits épuisés, service qui ne répond pas) : les lectures normales, elles, retombent sur
la voix du navigateur sans bruit pour qu'aucune annonce ne soit perdue.

Un moteur est un objet à deux méthodes (`available()` et `speak(texte)`, qui rend un WAV) et le même
cache de 40 phrases : en ajouter un autre (ElevenLabs, Mistral, Gemini, Google, Azure) revient à
écrire une classe et une ligne de choix.

## Conséquences

- Avec OpenAI, les phrases dites (noms d'agents, questions, noms de projets) quittent la machine :
  la page de réglages le dit. À ne pas choisir pour un projet confidentiel sans l'accord du client,
  comme pour les fournisseurs de l'ADR 0036.
- Chaque annonce dite avec OpenAI coûte quelques fractions de centime (tarif donné par un tiers :
  environ 1,5 centime la minute de parole). Les phrases répétées sont gardées en mémoire et ne
  coûtent qu'une fois.
- Un abonnement ne peut pas servir à cela : sans clé d'API, OpenAI n'est pas proposé.
- Un blog tiers cite une règle d'Anthropic qui réserve l'authentification par abonnement à l'usage
  individuel de Claude Code. Elle ne concerne pas ce choix de voix, mais elle doit être vérifiée avant
  de vendre une installation qui prêterait un abonnement à des agents.
- La reconnaissance (comprendre la personne) reste celle du navigateur ; l'ADR 0037 dit pourquoi
  Whisper n'est pas encore assez rapide sur une machine modeste.
