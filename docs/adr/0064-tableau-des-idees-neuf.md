# 0064. « Partir d'une idée » ouvre un tableau neuf ; les anciennes idées sont rangées

- Statut : acceptée, faite (2026-12-06)
- Date : 2026-12-06
- Modifie : ADR 0059 (de l'idée au projet), ADR 0062 (« Nouveau projet »)

## Contexte

Le tableau blanc des idées (ADR 0059) est commun à tout Polyagent : il n'appartient à aucun
projet. « Nouveau projet » > « Partir d'une idée » (ADR 0062) ouvrait donc le même tableau, avec
toutes les idées déjà posées, étudiées, lancées ou refusées. Pour un nouveau départ (une démo, un
autre sujet), la personne devait les supprimer une à une, et perdait alors leurs études.

## Décision

- Une idée et un post-it peuvent être **rangés** (`archivedAt`) : gardés avec leur étude, mais
  hors du tableau. Rien n'est supprimé.
- **« Partir d'une idée »**, sur l'écran d'accueil, range toutes les idées et tous les post-it du
  tableau avant de l'ouvrir : la personne part d'un tableau neuf.
- Dans la page Idées, le bouton **« Tableau neuf (ranger les idées) »** fait la même chose.
- Les idées rangées sont dans la section repliée **« Anciennes idées »**, avec leur statut. Une
  ancienne idée choisie montre sa fiche et son étude, et **« Ressortir sur le tableau »** la
  remet, avec ses post-it.
- Une idée **lancée ou refusée** est rangée d'elle-même, avec ses post-it. « Plus tard » et un
  POC la laissent sur le tableau.
- API : `POST /api/idees/ranger`, `POST /api/idees/idees/:id/ressortir`.

## Conséquences

- Chaque départ par une idée commence sur un tableau vide, sans rien perdre.
- Le tableau ne garde que les idées en cours : il ne grossit plus avec les projets lancés.
- Le directeur lit toujours toutes les idées, rangées comprises (avec `archivedAt`).
