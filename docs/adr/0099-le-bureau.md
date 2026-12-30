# 0099. Le bureau : voir les agents au travail

- Statut : acceptée
- Date : 2026-12-26

## Contexte

Avec une dizaine d'agents, la grille de terminaux ne dit pas d'un coup d'œil qui travaille et qui attend
une réponse. La frise du haut le dit, mais en petits points de couleur.

## Décision

- Un bouton « Bureau » montre les agents comme des personnes dans un open space, **à la place** de la
  grille. Le même bouton y ramène. Éteint par défaut, retenu dans ce navigateur.
- **Une seule grande pièce**, sans cadre par agent ni par équipe : bureaux, fenêtres, plantes, coin café,
  canapé. Un premier essai, une pièce par équipe et chacun assis derrière son bureau, a été refusé : on
  n'y voyait pas une équipe vivre.
- Ce que fait une personne dit quelque chose de vrai, avec les mêmes règles que la frise (`agentTone`).
  Au travail ou en erreur, elle est à son bureau ; elle se lève et lève la main si elle attend une
  réponse ; elle vient au bureau de celui qui dirige, un dossier à la main, quand son travail est prêt à
  fusionner ; elle dort sur le canapé en veille. **Au repos seulement**, elle marche, prend un café,
  discute ou joue au ping-pong à deux, s'assoit sur le canapé, regarde dehors : ces gestes-là sont un décor, pas de vrais échanges entre agents.
- Le directeur porte un costume sombre et une cravate rouge, le chef de projet un costume gris et une
  cravate bleue ; les autres, la couleur de leur équipe, avec une cravate pour un chef d'équipe.
- La question d'un agent qui attend est écrite au-dessus de sa tête ; ce que fait la personne sous la
  souris est écrit en bas de la pièce. Le tableau blanc compte les agents : une note par agent, au travail,
  en attente, en erreur ou prêt. L'horloge et la lumière des fenêtres suivent l'heure de l'ordinateur.
- La pièce s'allonge pour remplir la page et reçoit une table de réunion quand il reste assez de place.
- Une barre de traction, au repos aussi : le responsable des compétences (ou le coach d'un projet), s'il est
  au repos, vient compter les tractions de celui qui s'entraîne. Un décor, clin d'œil à son vrai travail.
- Un chat s'y promène : il ne représente aucun agent.
- Un clic sur quelqu'un ouvre son terminal à côté, avec son bloc de discours (ADR-0095). Le fermer
  n'arrête pas l'agent.

## Conséquences

- Aucune dépendance, image ou réglage du serveur en plus : la page dessine avec ce qu'elle reçoit déjà.
  L'installation et la licence ne changent pas.
- Les déplacements (`lib/openSpace.ts`) sont calculés dans la page, 20 fois par seconde au plus, arrêtés
  quand elle est cachée. Personne ne marche si le système demande moins d'animations.
- Schéma, aperçu et nouveau terminal ramènent à la grille : le bureau prend toute la page.
