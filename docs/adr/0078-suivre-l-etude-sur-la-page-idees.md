# 0078. Suivre l’étude et répondre aux agents sur la page Idées

- Statut : acceptée
- Date : 2026-12-23
- Complète les ADR 0048, 0059 et 0077.

## Contexte

Essai réel : après « Lancer l’étude », le tableau blanc couvre les terminaux. Les quatre agents
attendaient la réponse à « faire confiance à ce dossier », et la page n’affichait que « en cours… ».
La personne croyait qu’ils travaillaient.

## Décision

- Pendant une étude, un panneau au milieu du tableau blanc montre chaque agent : sa partie, ce qu’il
  fait, le temps écoulé et les parties écrites. Il se réduit pour retrouver les post-it.
- Une question d’un agent s’y affiche et s’y répond, par un bouton par choix ou un texte libre. Un
  seul bouton fait confiance aux dossiers de tous les agents qui le demandent. Polyagent ne répond
  jamais de lui-même.
- Un agent en veille, après un redémarrage de Polyagent par exemple, se réveille d’un bouton : le
  message de l’étude, gardé, lui est alors remis.
- Un message gardé n’est jamais tapé tant qu’un menu peut être à l’écran. Un menu redessiné (la page
  s’ouvre, le terminal change de taille) passait pour du travail : le message validait « No, exit » et
  Claude Code s’arrêtait. Seul un écran sans menu, relu au calme, ou un hook prouve la réponse.
- Un agent arrêté parce que son dossier a été refusé le dit, garde son message et se relance.
- « Ce qu’il fait » (`doing`) vient des hooks de Claude Code : l’outil appelé, dit en mots simples.
  Une commande n’est jamais montrée, car elle peut contenir un secret. Aucun jeton n’est dépensé.

## Conséquences

- Une IA sans hooks (Codex, Gemini, Aider) montre seulement « Réfléchit… », l’attente ou l’arrêt.
- Une réponse envoyée ne peut pas l’être deux fois tant que l’agent n’a pas changé d’état.
