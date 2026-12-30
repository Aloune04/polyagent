/** English texts of an AI that stopped on its own (ADR-0087). */
export default {
  'IA arrêtée': 'AI stopped',
  'Relancer l’IA': 'Restart the AI',
  'L’IA repart dans un nouveau terminal et reprend sa conversation':
    'The AI starts again in a new terminal and picks up its conversation',
  'directeur : IA arrêtée': 'director: AI stopped',
  'Quand l’IA d’un agent s’arrête toute seule, Polyagent le voit en moins d’une minute : point orange « IA arrêtée », message sous son terminal et notification si vous les avez activées. « Relancer l’IA » la fait repartir sur sa conversation. Polyagent ne la relance jamais seul, pour ne pas dépenser de jetons en boucle ; les questions et comptes rendus qui l’attendaient sont gardés.':
    'When the AI of an agent stops by itself, Polyagent sees it in less than a minute: orange dot “AI stopped”, a message under its terminal and a notification if you turned them on. “Restart the AI” starts it again on its conversation. Polyagent never restarts it alone, so as not to spend tokens in a loop; the questions and reports that were waiting for it are kept.',
} satisfies Record<string, string>;
