import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  Controls,
  Handle,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
  type ReactFlowInstance,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import dagre from '@dagrejs/dagre';
import {
  ATTENTION_LABEL,
  STEP_STATUS_LABEL,
  stepAgents,
  stepAttention,
  stepStatus,
  type AgentInfo,
  type PlanStep,
  type ProjectPlan,
  type StepStatus,
} from '@multi-ide/shared';
import { t } from '../lib/i18n';
import { api } from '../lib/api';
import { useFitOnResize } from '../lib/fitOnResize';
import { useDwell } from '../lib/hoverZoom';

const NODE_W = 210;
const NODE_H = 110;

interface StepData extends Record<string, unknown> {
  step: PlanStep;
  status: StepStatus;
  agents: AgentInfo[];
  team?: string;
  selected: boolean;
  onAgent: (id: string) => void;
}

type StepNode = Node<StepData, 'step'>;

/** The AI is at work: not asleep, not at rest, not waiting for an answer. */
const isWorking = (a: AgentInfo) => a.activity.state === 'working' && !a.sleep;

function StepNodeView({ data }: NodeProps<StepNode>) {
  const { step, status, agents, team, selected, onAgent } = data;
  const working = agents.filter(isWorking);
  const attention = stepAttention(step, agents);
  // Rest the mouse on a step for 3 seconds: it grows, to be read.
  const { zoomed, onMouseEnter, onMouseLeave } = useDwell();
  return (
    <div
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className={`plan-step step-${status} ${selected ? 'selected' : ''} ${working.length > 0 ? 'plan-step-working' : ''} ${zoomed ? 'plan-step-zoomed' : ''}`}
      data-working={working.length > 0 ? working.length : undefined}
      data-testid="plan-step"
      data-step={step.id}
      data-status={status}
      data-team={step.team}
      title={[
        t('{id} : {title}', { id: step.id, title: step.title }),
        step.dependsOn.length > 0 && t('Après : {steps}', { steps: step.dependsOn.join(', ') }),
        step.files.length > 0 && t('Fichiers : {files}', { files: step.files.join(', ') }),
      ]
        .filter(Boolean)
        .join('\n')}
    >
      <Handle type="target" position={Position.Top} />
      <div className="plan-step-top">
        <span className="plan-step-title">{step.title}</span>
        {working.length > 0 && (
          <span
            className="plan-step-work"
            data-testid="plan-step-work"
            role="img"
            aria-label={t('{names} au travail', { names: working.map((a) => a.name).join(', ') })}
            title={t('Au travail : {names}', { names: working.map((a) => a.name).join(', ') })}
          />
        )}
      </div>
      <div className="plan-step-middle">
        <span className="plan-team">{team ?? t('Sans équipe')}</span>
        <span className={`step-status step-${status}`}>{t(STEP_STATUS_LABEL[status])}</span>
      </div>
      {attention && (
        <div
          className="plan-step-attention"
          data-testid="plan-step-attention"
          data-attention={attention.kind}
          title={attention.reason}
        >
          {t(ATTENTION_LABEL[attention.kind])}
        </div>
      )}
      <div className="plan-step-agents">
        {agents.length === 0 ? (
          <span className="hint">{t('Aucun agent')}</span>
        ) : (
          agents.map((a) => (
            <button
              key={a.id}
              className={`plan-agent ${a.role?.leads ? 'plan-agent-chef' : ''} ${isWorking(a) ? 'plan-agent-working' : ''}`}
              title={t('Voir {name}', { name: a.name })}
              onClick={(e) => {
                e.stopPropagation();
                onAgent(a.id);
              }}
            >
              {a.name}
            </button>
          ))
        )}
      </div>
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}

// The labels of @multi-ide/shared shown through t(), listed for scripts/verifier-traductions.mjs:
// « Attend une réponse », « Prête à fusionner », « Terminée », « À valider par la personne »,
// « Avance seule ».
const nodeTypes = { step: StepNodeView };

interface Props {
  plan?: ProjectPlan;
  agents: AgentInfo[];
  /** Agent shown in the preview. */
  selectedId?: string;
  onSelectAgent: (id: string) => void;
  layoutKey?: string;
}

/**
 * The validated plan as it runs: one node per step, after the steps it waits for, coloured by
 * team, with where it stands and the agents working on it.
 */
export function PlanView({ plan, agents, selectedId, onSelectAgent, layoutKey = '' }: Props) {
  const [flow, setFlow] = useState<ReactFlowInstance<StepNode>>();
  const box = useRef<HTMLDivElement>(null);
  useFitOnResize(box, flow);
  const [teamNames, setTeamNames] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    api.roles().then(
      (r) => setTeamNames(new Map(r.teams.map((team) => [team.id, team.name]))),
      () => {},
    );
  }, [plan?.validatedAt]);

  const statuses = useMemo(
    () => new Map(plan?.steps.map((s) => [s.id, stepStatus(s, agents)]) ?? []),
    [plan, agents],
  );
  const layout = useMemo(() => (plan ? layoutSteps(plan.steps) : undefined), [plan]);
  const nodes = useMemo<StepNode[]>(
    () =>
      layout?.nodes.map((n) => {
        const step = n.step;
        const working = stepAgents(step, agents);
        return {
          id: step.id,
          type: 'step',
          position: n.position,
          // Fixed size: the nodes are redrawn at each agent event and must not wait to be measured.
          width: NODE_W,
          height: NODE_H,
          data: {
            step,
            status: statuses.get(step.id) ?? 'todo',
            agents: working,
            team: step.team && (teamNames.get(step.team) ?? step.team),
            selected: working.some((a) => a.id === selectedId),
            onAgent: onSelectAgent,
          },
        };
      }) ?? [],
    [layout, agents, statuses, teamNames, selectedId, onSelectAgent],
  );

  if (!plan) {
    return (
      <div className="plan-empty" data-testid="plan-view">
        <p>{t('Pas encore de plan validé.')}</p>
        <p className="hint">
          {t(
            'Le chef de projet propose un plan dans son terminal. Dès que vous répondez « oui », il le publie : ses étapes s’affichent ici et suivent le travail des agents.',
          )}
        </p>
      </div>
    );
  }

  const done = plan.steps.filter((s) => statuses.get(s.id) === 'done').length;
  return (
    <div className="plan-view" data-testid="plan-view">
      <div className="plan-header">
        <div className="plan-objective" title={plan.objective}>
          <strong>{t('Plan :')}</strong> {plan.objective}
        </div>
        <div className="plan-progress" data-testid="plan-progress">
          <span>
            {t(done > 1 ? '{done}/{total} étapes terminées' : '{done}/{total} étape terminée', {
              done,
              total: plan.steps.length,
            })}
          </span>
          <span className="plan-bar" aria-hidden>
            <span style={{ width: `${(done / plan.steps.length) * 100}%` }} />
          </span>
        </div>
        <button
          className="link-button"
          title={t('Retirer ce plan du schéma (les agents restent)')}
          onClick={() => {
            if (confirm(t('Retirer ce plan du schéma ? Les agents continuent leur travail.'))) {
              void api.clearPlan();
            }
          }}
        >
          {t('Retirer')}
        </button>
      </div>
      <div className="schema plan-graph" ref={box}>
        <ReactFlow
          key={`${plan.validatedAt}#${layoutKey}`}
          nodes={nodes}
          edges={layout!.edges}
          nodeTypes={nodeTypes}
          onInit={setFlow}
          onNodeClick={(_e, node) => {
            const working = (node as StepNode).data.agents;
            const first = working.find((a) => !a.role?.leads) ?? working[0];
            if (first) onSelectAgent(first.id);
          }}
          fitView
          fitViewOptions={{ padding: 0.15, maxZoom: 1 }}
          nodesDraggable={false}
          nodesConnectable={false}
          proOptions={{ hideAttribution: true }}
          colorMode="dark"
          minZoom={0.3}
        >
          <Background gap={16} size={1} />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>
    </div>
  );
}

/** Steps top-down: a step sits below the steps it waits for. */
function layoutSteps(steps: PlanStep[]): {
  nodes: { step: PlanStep; position: { x: number; y: number } }[];
  edges: Edge[];
} {
  const g = new dagre.graphlib.Graph();
  g.setGraph({ rankdir: 'TB', nodesep: 28, ranksep: 44 });
  g.setDefaultEdgeLabel(() => ({}));
  for (const step of steps) g.setNode(step.id, { width: NODE_W, height: NODE_H });
  const edges: Edge[] = [];
  for (const step of steps) {
    for (const before of step.dependsOn) {
      g.setEdge(before, step.id);
      edges.push({ id: `${before}->${step.id}`, source: before, target: step.id });
    }
  }
  dagre.layout(g);
  return {
    nodes: steps.map((step) => {
      const pos = g.node(step.id);
      return { step, position: { x: pos.x - NODE_W / 2, y: pos.y - NODE_H / 2 } };
    }),
    edges,
  };
}
