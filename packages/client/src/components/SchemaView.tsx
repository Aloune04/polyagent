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
import type {
  AgentInfo,
  GraphNode,
  GraphResponse,
  NodeStatus,
  ProjectPlan,
} from '@multi-ide/shared';
import { rich, t } from '../lib/i18n';
import { api } from '../lib/api';
import { useFitOnResize } from '../lib/fitOnResize';

export const STATUS_LABEL: Record<NodeStatus, string> = {
  todo: t('À faire'),
  'in-progress': t('En cours'),
  done: t('Terminé'),
  error: t('Erreur'),
};

const KIND_LABEL: Record<GraphNode['kind'], string> = {
  entry: t('entrée'),
  component: t('composant'),
  module: t('module'),
  style: t('style'),
};

const NODE_W = 170;
const NODE_H = 58;

type FileNode = Node<{ node: GraphNode; selected: boolean; agentNames?: string }, 'file'>;

function FileNodeView({ data }: NodeProps<FileNode>) {
  const { node, selected, agentNames } = data;
  const steps = node.steps?.length
    ? t('Étapes du plan : {steps}', { steps: node.steps.join(', ') })
    : '';
  return (
    <div
      className={`schema-node status-${node.status} kind-${node.kind} ${node.planned ? 'planned' : ''} ${selected ? 'selected' : ''}`}
      data-testid="schema-node"
      data-file={node.id}
      data-status={node.status}
      data-agents={node.agents?.join(' ')}
      title={[
        node.id,
        node.description,
        agentNames && t('Agents : {names}', { names: agentNames }),
        steps,
        ...node.errors,
      ]
        .filter(Boolean)
        .join('\n')}
    >
      <Handle type="target" position={Position.Top} />
      <div className="schema-node-top">
        <span className="schema-node-label">{node.label}</span>
        {node.changed && <span className="schema-changed" title={t("Modifié par l'agent")} />}
      </div>
      <div className="schema-node-bottom">
        {agentNames ? (
          <span className="schema-agents">{agentNames}</span>
        ) : (
          <span className="schema-kind">{KIND_LABEL[node.kind]}</span>
        )}
        <span className={`schema-status status-${node.status}`}>{STATUS_LABEL[node.status]}</span>
      </div>
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}

const nodeTypes = { file: FileNodeView };

interface Props {
  agent: AgentInfo;
  selectedFile?: string;
  onSelect: (file: string) => void;
  /** Changes when the available space changes, to re-fit the graph. */
  layoutKey?: string;
  /** Show the graph as it was at this step of the agent's history (replay). */
  step?: number;
}

/** Architecture graph of an agent's project, refreshed whenever its files or build change. */
export function SchemaView({ agent, selectedFile, onSelect, layoutKey = '', step }: Props) {
  const { build } = agent;
  const refreshKey = [
    agent.id,
    build.run,
    build.status,
    build.stale,
    agent.changedFiles.join('|'),
    agent.commitsAhead,
    step ?? 'live',
  ].join('#');
  const { graph, error } = useGraph(
    () => (step === undefined ? api.graph(agent.id) : api.historyGraph(agent.id, step)),
    refreshKey,
  );
  return (
    <GraphCanvas
      graph={graph}
      error={error}
      selectedFile={selectedFile}
      onSelect={(node) => onSelect(node.id)}
      layoutKey={layoutKey}
    />
  );
}

interface ProjectProps {
  agents: AgentInfo[];
  plan?: ProjectPlan;
  /** Commits of the base branch: a merge changes the overview. */
  baseCommits?: number;
  selectedFile?: string;
  onSelect: (node: GraphNode) => void;
  layoutKey?: string;
}

/**
 * Overview of the whole project: the base branch, the files each agent adds or changes (with
 * their names) and the files the plan announces, « à faire » until someone writes them.
 */
export function ProjectSchema({
  agents,
  plan,
  baseCommits,
  selectedFile,
  onSelect,
  layoutKey = '',
}: ProjectProps) {
  const refreshKey = [
    baseCommits,
    plan?.validatedAt,
    ...agents.map((a) =>
      [a.id, a.build.run, a.build.status, a.changedFiles.join('|'), a.commitsAhead].join(':'),
    ),
  ].join('#');
  const { graph, error } = useGraph(() => api.projectGraph(), refreshKey);
  const names = useMemo(() => new Map(agents.map((a) => [a.id, a.name])), [agents]);
  return (
    <GraphCanvas
      graph={graph}
      error={error}
      selectedFile={selectedFile}
      onSelect={onSelect}
      layoutKey={layoutKey}
      agentNames={(node) => node.agents?.map((id) => names.get(id) ?? id).join(', ')}
      testId="project-schema"
    />
  );
}

/** Loads a graph, again each time `refreshKey` changes. */
function useGraph(load: () => Promise<GraphResponse>, refreshKey: string) {
  const [graph, setGraph] = useState<GraphResponse>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    let cancelled = false;
    load().then(
      (g) => {
        if (cancelled) return;
        setGraph(g);
        setError(undefined);
      },
      (err: Error) => !cancelled && setError(err.message),
    );
    return () => {
      cancelled = true;
    };
    // refreshKey captures everything that can change the graph
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey]);
  return { graph, error };
}

interface CanvasProps {
  graph?: GraphResponse;
  error?: string;
  selectedFile?: string;
  onSelect: (node: GraphNode) => void;
  layoutKey: string;
  /** Names of the agents changing a node, shown on it (overview). */
  agentNames?: (node: GraphNode) => string | undefined;
  testId?: string;
}

function GraphCanvas({
  graph,
  error,
  selectedFile,
  onSelect,
  layoutKey,
  agentNames,
  testId = 'schema',
}: CanvasProps) {
  const [flow, setFlow] = useState<ReactFlowInstance<FileNode>>();
  const box = useRef<HTMLDivElement>(null);
  useFitOnResize(box, flow);
  const layout = useMemo(() => (graph ? layoutGraph(graph) : undefined), [graph]);
  const nodes = useMemo<FileNode[]>(
    () =>
      layout?.nodes.map((n) => ({
        ...n,
        data: {
          ...n.data,
          selected: n.id === selectedFile,
          agentNames: agentNames?.(n.data.node) || undefined,
        },
      })) ?? [],
    [layout, selectedFile, agentNames],
  );

  // Bring the selected node to the center (clicks, preview picks and voice commands).
  const target = layout?.nodes.find((n) => n.id === selectedFile);
  useEffect(() => {
    if (!flow || !target) return;
    void flow.setCenter(target.position.x + NODE_W / 2, target.position.y + NODE_H / 2, {
      zoom: Math.max(flow.getZoom(), 0.9),
      duration: 400,
    });
  }, [flow, target]);

  if (error) return <p className="form-error schema-message">{error}</p>;
  if (!layout) return <p className="empty schema-message">{t('Chargement du schéma…')}</p>;
  if (layout.nodes.length === 0) {
    return (
      <p className="empty schema-message" data-testid={testId}>
        {rich(
          'Aucun fichier à dessiner : le schéma montre les fichiers du dossier {folder} de l’application web.',
          { folder: <code>src/</code> },
        )}
      </p>
    );
  }

  return (
    <div className="schema" data-testid={testId} ref={box}>
      <ReactFlow
        // Remount (and so re-fit the view) when nodes appear/disappear or space changes.
        key={`${layout.nodes.map((n) => n.id).join('|')}#${layoutKey}`}
        nodes={nodes}
        edges={layout.edges}
        nodeTypes={nodeTypes}
        onNodeClick={(_e, node) => onSelect(node.data.node)}
        onInit={setFlow}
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
      <div className="schema-legend">
        {(Object.keys(STATUS_LABEL) as NodeStatus[]).map((s) => (
          <span key={s} className={`schema-status status-${s}`}>
            {STATUS_LABEL[s]}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Top-down layered layout (entry at the top, leaves at the bottom). */
function layoutGraph(graph: GraphResponse): { nodes: FileNode[]; edges: Edge[] } {
  const g = new dagre.graphlib.Graph();
  g.setGraph({ rankdir: 'TB', nodesep: 24, ranksep: 48 });
  g.setDefaultEdgeLabel(() => ({}));
  for (const node of graph.nodes) g.setNode(node.id, { width: NODE_W, height: NODE_H });
  for (const edge of graph.edges) g.setEdge(edge.from, edge.to);
  dagre.layout(g);

  return {
    nodes: graph.nodes.map((node) => {
      const pos = g.node(node.id);
      return {
        id: node.id,
        type: 'file',
        position: { x: pos.x - NODE_W / 2, y: pos.y - NODE_H / 2 },
        // Fixed size: redrawn nodes are shown at once, without waiting to be measured.
        width: NODE_W,
        height: NODE_H,
        data: { node, selected: false },
      };
    }),
    edges: graph.edges.map((e) => ({
      id: `${e.from}->${e.to}`,
      source: e.from,
      target: e.to,
      animated: e.planned,
      className: e.planned ? 'edge-planned' : undefined,
    })),
  };
}
