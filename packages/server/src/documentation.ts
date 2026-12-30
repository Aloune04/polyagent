/**
 * The documentation every new project starts with (ADR-0075): one short file per question, said to
 * be filled in. Written before the first commit, so each agent has it on its branch.
 */
const TO_FILL = '_À compléter : la première carte du projet s’en charge._';

export function startingDocs(name: string): Record<string, string> {
  const page = (title: string, intro: string, sections: string[]) =>
    [`# ${title}`, intro, ...sections.map((s) => `## ${s}\n\n${TO_FILL}`)].join('\n\n') + '\n';
  return {
    'docs/spec.md': page(
      `Spécification de ${name}`,
      'Ce que fait le projet, pour qui, et ses limites.',
      ['But et public', 'Fonctions', 'Règles et contraintes', 'Hors du projet'],
    ),
    'docs/adr/README.md': `# Décisions d’architecture (ADR)

Une décision structurante = un fichier \`0001-titre-court.md\` dans ce dossier. Une décision ne se
réécrit pas : une nouvelle ADR la remplace.

Modèle :

\`\`\`markdown
# 0001. Titre de la décision

- Statut : proposée
- Date : AAAA-MM-JJ

## Contexte

## Décision

## Conséquences
\`\`\`
`,
    'docs/roadmap.md': page('Feuille de route', 'Ce qui est fait, en cours et à venir.', [
      'Fait',
      'En cours',
      'À venir',
    ]),
    'docs/runbook.md': page('Runbook', 'Installer, lancer, vérifier et dépanner le projet.', [
      'Installer et lancer',
      'Réglages',
      'Vérifier',
      'Dépannage',
    ]),
    'docs/tutoriel.md': page('Tutoriel', 'Prendre le projet en main, pas à pas.', [
      'Avant de commencer',
      'Premiers pas',
    ]),
    'CHANGELOG.md': `# Changelog

Les changements notables, du plus récent au plus ancien.

## Non publié

- Projet créé.
`,
  };
}

/** What a README says of these files. */
export const DOCS_INDEX = `## Documentation

- [Spécification](docs/spec.md) : ce que fait le projet
- [Décisions (ADR)](docs/adr/README.md) : les choix et leurs raisons
- [Feuille de route](docs/roadmap.md) : fait, en cours, à venir
- [Runbook](docs/runbook.md) : installer, lancer, dépanner
- [Tutoriel](docs/tutoriel.md) : prendre en main
- [Changelog](CHANGELOG.md) : ce qui a changé
`;

/** The first task of a chef de projet, by the way the person follows the work (ADR-0075). */
export function firstTask(board: boolean, tracking: string): string {
  const docs =
    'complète la documentation créée avec le projet (docs/spec.md, premières ADR dans docs/adr/, docs/roadmap.md, docs/runbook.md, docs/tutoriel.md)';
  return board
    ? `Lis docs/idee.md. ${tracking} Dès ce premier tour, propose avec proposer_decoupage plusieurs cartes et un premier sprint, sans attendre de réponse : la première carte ${docs}, puis une carte par partie livrable de l’idée, jamais une seule carte pour tout. Note tes hypothèses dans les cartes. Dis ensuite à la personne que le brouillon l’attend au-dessus du tableau (vue Tableau), où elle garde, modifie ou retire chaque carte.`
    : `Lis docs/idee.md et propose un premier plan à la personne. ${tracking} La première étape du plan ${docs}.`;
}
