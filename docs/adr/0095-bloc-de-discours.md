# 0095. Un bloc de discours sous chaque terminal d’agent, une seule taille par terminal

- Statut : acceptée
- Date : 2026-12-24

## Contexte

Le terminal du directeur (Codex) apparaissait coupé en deux, avec deux zones d’écriture. Codex
dessine tout l’écran : il place chaque ligne selon la taille du terminal.

Deux causes ont été reproduites avec un faux programme plein écran
(`packages/server/fake-agents/plein-ecran.mjs`) :

- **Deux tailles pour un terminal.** Quand le même terminal est affiché par deux pages (deux onglets
  du navigateur, le PC et le téléphone), la dernière impose sa taille au programme, et l’autre page
  garde la sienne. Le programme dessine 16 lignes en haut d’une page qui en montre 43 : l’ancienne
  zone d’écriture reste dessous.
- **État décalé à la reconnexion.** Après un rétrécissement, xterm.js garde les cellules cachées au-delà
  de la nouvelle largeur. L’état envoyé à une page qui se connecte (ADR-0082) les contenait : les
  lignes suivantes étaient décalées.

De plus, l’endroit où écrire n’était pas visible : c’était la ligne de saisie de l’IA, dans son
terminal, différente pour chaque IA.

## Décision

**Une seule taille.** Le serveur annonce chaque changement de taille à toutes les pages (`size`), dans
l’ordre de la sortie. Une page demande une taille, mais ne l’applique qu’à cette annonce. La page où
l’on revient ou écrit reprend sa taille ; les autres suivent, en réduisant leurs lettres si besoin.
L’état envoyé à la connexion s’arrête à la largeur de l’écran.

**Le bloc de discours.** Une zone d’écriture en bas de chaque terminal d’agent, Direction et guide
compris (« Message box » en anglais). Les terminaux simples (« + Terminal ») n’en ont pas.

- Un clic sur la fenêtre du terminal y place le curseur, ou la souris qui y reste une demi-seconde.
  Jamais pendant une saisie ailleurs ni depuis un champ rempli (règle de l’ADR-0082, inchangée).
- Entrée envoie, Maj+Entrée passe à la ligne. Le texte n’est que dans le bloc jusqu’à l’envoi.
- Le brouillon est gardé par agent dans l’onglet du navigateur, même après un rechargement.
- Bloc vide : flèches, Entrée, Tab, Ctrl+lettre vont à l’IA. Échap, Maj+Tab et Ctrl+C y vont
  toujours ; Ctrl+C copie s’il y a une sélection.
- Quand l’IA montre un menu ou un « (o/n) », chaque touche lui va directement si le bloc est vide. Un
  texte déjà commencé reste et n’est pas envoyé : Entrée validerait le choix marqué. « Répondre au
  choix » passe alors les touches à l’IA. Les touches tapées à l’instant où le menu apparaît sont
  ignorées.
- Le bloc grandit par-dessus le terminal, sans en changer la taille : l’IA n’a rien à redessiner.

## Conséquences

- Une page plus grande que celle où l’on écrit montre un terminal plus petit, avec du vide.
- Les propositions de l’IA pendant la frappe (commandes « / », fichiers « @ ») ne s’affichent plus : le
  texte lui arrive d’un coup. Les commandes tapées en entier marchent.
- Un menu est reconnu à l’écran (« ❯ 1. », « Enter to confirm », « (o/n) ») ou par le serveur. Un menu
  d’une forme inconnue peut encore recevoir un texte et son Entrée.
