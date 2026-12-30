import { useEffect, useState } from 'react';
import type { AgentInfo, Difficulty, RoleInfo } from '@multi-ide/shared';
import { api } from '../lib/api';
import { t } from '../lib/i18n';

/** Name and colour class of each difficulty level: blue, yellow, orange, red. */
const LEVELS: Record<Difficulty, string> = {
  1: t('mécanique'),
  2: t('fonctionnalité bornée'),
  3: t('plusieurs modules ou risque'),
  4: t('décision ou relecture finale'),
};

/** The roles of the catalogue, fetched once for all the agents on the page. */
let catalog: Promise<RoleInfo[]> | undefined;
function loadRoles(): Promise<RoleInfo[]> {
  catalog ??= api.roles().then(
    (r) => r.roles,
    () => {
      catalog = undefined;
      return [];
    },
  );
  return catalog;
}

/** Connectors (MCP servers) and tools of IDE a role gives its AI, by name. */
export function roleConnectors(role: RoleInfo | undefined): string[] {
  if (!role) return [];
  return [
    ...(role.tools ? [`IDE (${role.tools})`] : []),
    ...(role.mcp ?? []),
    ...(role.mcpTools ?? []),
    ...(role.allow ?? []),
  ];
}

/**
 * What an agent runs on, at a glance: its model with the colour of the task's difficulty,
 * then how many connectors and skills its role gives it (the names in the tooltip).
 */
export function AgentCapabilities({ agent }: { agent: AgentInfo }) {
  const [role, setRole] = useState<RoleInfo>();
  const roleId = agent.role?.id;
  useEffect(() => {
    if (!roleId) return;
    let live = true;
    void loadRoles().then((roles) => {
      if (live) setRole(roles.find((r) => r.id === roleId));
    });
    return () => {
      live = false;
    };
  }, [roleId]);

  const { difficulty, model } = agent;
  const connectors = roleConnectors(role);
  const skills = role?.skills ?? [];
  if (!difficulty && !model && connectors.length === 0 && skills.length === 0) return null;
  return (
    <>
      {(difficulty || model) && (
        <span
          className={`role-badge level-badge${difficulty ? ` level-${difficulty}` : ''}`}
          data-testid="level-badge"
          data-level={difficulty}
          title={
            difficulty
              ? t(
                  agent.justification
                    ? 'Difficulté {n} ({level}) : {reason}'
                    : 'Difficulté {n} ({level})',
                  {
                    n: difficulty,
                    level: LEVELS[difficulty],
                    reason: agent.justification ?? '',
                  },
                )
              : t('Modèle choisi à la création')
          }
        >
          {difficulty ? `${difficulty} · ` : ''}
          {model ?? t('modèle par défaut')}
        </span>
      )}
      {connectors.length > 0 && (
        <span
          className="role-badge extras-badge"
          data-testid="connectors-badge"
          title={t('Connecteurs : {names}', { names: connectors.join(', ') })}
        >
          {t(connectors.length > 1 ? '{n} connecteurs' : '{n} connecteur', {
            n: connectors.length,
          })}
        </span>
      )}
      {skills.length > 0 && (
        <span
          className="role-badge extras-badge"
          data-testid="skills-badge"
          title={t('Compétences : {names}', { names: skills.join(', ') })}
        >
          {t(skills.length > 1 ? '{n} compétences' : '{n} compétence', { n: skills.length })}
        </span>
      )}
    </>
  );
}
