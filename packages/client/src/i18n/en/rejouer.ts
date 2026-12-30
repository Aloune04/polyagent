/** English texts of the music of a project played again (ADR-0088). */
export default {
  'Rejouer la musique du projet': 'Replay the project’s music',
  'Rejouer la musique du projet, du début à aujourd’hui':
    'Replay the project’s music, from the beginning until today',
  'Musique du projet {project}': 'Music of the project {project}',
  Arrêter: 'Stop',
  'Avancement de la musique': 'Progress of the music',
  'Lecture de l’historique…': 'Reading the history…',
  'Rien à rejouer : ce projet n’a pas encore d’historique.':
    'Nothing to replay: this project has no history yet.',
  'La note avec une flèche, juste à côté, rejoue la musique du projet affiché, du début à aujourd’hui, en une à trois minutes. Une petite fenêtre montre l’avancement et qui joue, avec « Pause » et « Arrêter ». Les agents fermés depuis jouent aussi ; pour les plus anciens, ce sont les commits du projet. La musique en direct se tait pendant ce temps, puis reprend.':
    'The note with an arrow, right beside it, replays the music of the project shown, from the beginning until today, in one to three minutes. A small window shows the progress and who is playing, with “Pause” and “Stop”. Agents closed since then play too; for the oldest ones, the project’s commits are used. The live music goes quiet meanwhile, then resumes.',
} satisfies Record<string, string>;
