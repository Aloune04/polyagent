import type { AgentInfo } from '@multi-ide/shared';
import { t } from './i18n';

/** What an agent does now, in one line. */
export function saying(agent: AgentInfo | undefined): string {
  if (!agent) return t('Arrive…');
  if (agent.startError) return agent.startError;
  if (agent.sleep) return t('En veille : son message l’attend.');
  if (agent.activity.state === 'waiting') return agent.activity.question ?? t('Attend une réponse');
  if (agent.activity.state === 'working') return agent.doing ?? t('Réfléchit…');
  if (agent.starting) return t('Démarre…');
  return agent.activity.last
    ? t('À l’arrêt : {last}', { last: agent.activity.last })
    : t('Au repos');
}

/** Claude Code's choices in a new folder, in the person's language. */
export function choiceName(option: string) {
  if (/^yes, i trust/i.test(option)) return t('Oui, faire confiance à ce dossier');
  if (/^no, exit/i.test(option)) return t('Non, arrêter cet agent');
  return option;
}
