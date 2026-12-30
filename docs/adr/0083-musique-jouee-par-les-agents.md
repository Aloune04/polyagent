# 0083. Une musique d’ambiance jouée par le code des agents

- Statut : acceptée
- Date : 2026-12-23

## Contexte

Suivre des agents qui codent est long et silencieux. La personne veut une musique de fond qu’elle
allume ou coupe, faite par leur travail et non par un fichier.

## Décision

- Un bouton « note de musique » dans la barre du haut, coupé par défaut.
- Chaque agent au travail, dans tous les projets ouverts, joue d’un instrument : piano, violoncelle,
  flûte, harpe, violon, clarinette, célesta, cor. Trois au plus jouent ensemble, à tour de rôle.
- Une ligne de code ajoutée fait une mesure, de trois notes au plus : un mot est une note, à sa place
  dans la ligne, de sa longueur ; ses lettres choisissent parmi les notes voisines de la précédente.
  Un agent qui
  n’écrit pas de code joue la phrase qui dit ce qu’il fait.
- L’harmonie vient de deux œuvres du domaine public : la valse lente et les deux accords de la
  _Gymnopédie n° 1_ de Satie, puis la suite d’accords du _Canon_ de Pachelbel. Leurs mélodies ne
  sont pas reprises : la mélodie est le code.
- Doux à l’oreille : tempo lent, pas de sauts, attaques lentes, aigus filtrés, volume bas.
- Un build réussi fait monter la harpe, un build rouge sonne au cor. Plus il y a d’agents, plus le
  tempo est vif (76 au plus).
- Volume (ajout du 30 décembre 2026) : un clic sur la note lance la musique et ouvre un panneau avec un
  curseur et « Couper la musique ». Au milieu, 50 %, le volume d’origine. Le curseur ne monte jamais les
  niveaux réservés à la voix (quelqu’un parle, « Dis Polyagent » écoute).
- Le son est fabriqué par le navigateur (Web Audio), sans fichier ni service externe.

## Conséquences

- Le code ne sort pas de la machine.
- Allumée, la page demande au serveur les modifications des agents au travail toutes les 8 secondes.
- La musique se tait quand aucun agent ne travaille et baisse quand quelqu’un parle.
- Les instruments sont imités : ce n’est pas un vrai orchestre.
- Deux pages ouvertes avec la musique jouent chacune la leur.
