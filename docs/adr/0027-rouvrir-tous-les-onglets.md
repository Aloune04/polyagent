# 0027. Rouvrir tous les onglets au lancement, aperçus en pause en arrière-plan

- Statut : acceptée
- Date : 2026-10-09
- Modifiée par : ADR 0060 (sans projet donné au lancement, l’écran d’accueil vient d’abord)

## Contexte

Avec plusieurs projets ouverts (ADR-0022) et l'onglet Direction (ADR-0024), `pnpm demarrer`
ne rouvrait que le dernier projet choisi : il fallait rouvrir chaque onglet à la main, et le
directeur ne revenait pas. La personne qui pilote veut retrouver au lancement tout ce qui était
ouvert. Plus il y a d'onglets, plus la mémoire compte : chaque agent d'une application web a son
serveur Vite d'aperçu (environ 230 Mo chacun, mesuré le 2026-10-09), même quand personne ne
regarde son projet.

## Décision

- Les réglages (`reglages.json`) gardent la liste des onglets ouverts (`open`), l'onglet
  Direction compris, mise à jour à chaque ouverture et fermeture. Le projet de démo n'y est
  pas : il ne s'ouvre que quand il n'y a rien d'autre.
- Au lancement, le projet choisi en dernier (ou celui de `--projet`) s'ouvre devant, puis les
  autres onglets de la liste à côté, dans leur ordre. Leurs agents reprennent seuls leur
  conversation (ADR-0020), directeur compris. Un dossier qui n'est plus un dépôt git est
  laissé de côté et sort de la liste.
- Seul l'onglet devant fait tourner les serveurs d'aperçu de ses agents. Dans les autres, les
  agents travaillent et compilent comme avant, leurs instantanés d'aperçu restent à jour, mais
  les serveurs Vite s'arrêtent. Ils redémarrent quand on choisit l'onglet, ou dès qu'une page
  (ou le navigateur d'un agent) demande cet aperçu : la première requête répond « Aperçu live
  en préparation… », les suivantes l'aperçu.

## Conséquences

- Un lancement rouvre tout, sans clic ; `pnpm demarrer` dit quels onglets sont revenus.
- La mémoire des aperçus ne dépend plus du nombre d'onglets, seulement des agents du projet
  devant : quatre agents web en arrière-plan, c'est environ 0,9 Go de moins (estimé à partir
  des 230 Mo mesurés par serveur d'aperçu).
- Revenir sur un onglet coûte le démarrage de ses serveurs Vite, quelques secondes.
- Un aperçu réveillé par une requête dans un onglet en arrière-plan reste allumé jusqu'à ce que
  cet onglet passe devant puis derrière à nouveau.
