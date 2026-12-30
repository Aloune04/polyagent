import { useEffect, useRef, useState } from 'react';
import {
  WS_EVENTS_PATH,
  type AgentInfo,
  type BoardState,
  type EventMessage,
  type ProjectState,
  type ProjectSummary,
} from '@multi-ide/shared';
import { incoming, serverText } from './serverText';

export interface LiveState {
  connected: boolean;
  project?: ProjectState;
  agents: AgentInfo[];
  /** The projects open in the IDE. */
  projects: ProjectSummary[];
  /** The agile board of the project, once it changed since the page opened (ADR-0050). */
  board?: BoardState;
  /** Counts the full states received: another project opened, or the server restarted. */
  generation: number;
}

/**
 * Subscribes to the server's event stream (project + agents) and reconnects if it drops.
 * Follows the project `projectId`, else the active one. `onLost`: that project could not be
 * reached (closed while the server was stopped).
 */
export function useEvents(
  projectId?: string,
  onLost?: () => void,
  onAnnounce?: (announce: Extract<EventMessage, { type: 'announce' }>) => void,
): LiveState {
  const [state, setState] = useState<LiveState>({
    connected: false,
    agents: [],
    projects: [],
    generation: 0,
  });
  const lost = useRef(onLost);
  const announced = useRef(onAnnounce);
  useEffect(() => {
    lost.current = onLost;
    announced.current = onAnnounce;
  });

  useEffect(() => {
    let ws: WebSocket | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let closed = false;

    const connect = () => {
      const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      // i18n-ignore : address
      const query = projectId ? `?projet=${encodeURIComponent(projectId)}` : '';
      const socket = new WebSocket(`${protocol}//${location.host}${WS_EVENTS_PATH}${query}`);
      let received = false;
      ws = socket;
      socket.onmessage = (event) => {
        received = true;
        const msg = incoming(JSON.parse(event.data as string) as EventMessage);
        // Something to say aloud is not part of the state shown.
        if (msg.type === 'announce') {
          msg.text = serverText(msg.text);
          announced.current?.(msg);
          return;
        }
        setState((prev) => apply(prev, msg));
      };
      socket.onclose = () => {
        setState((prev) => ({ ...prev, connected: false }));
        if (closed) return;
        // Refused at once: the project followed is no longer open.
        if (projectId && !received && lost.current) lost.current();
        retry = setTimeout(connect, 1000);
      };
    };
    connect();

    return () => {
      closed = true;
      clearTimeout(retry);
      if (ws) ws.onclose = null;
      ws?.close();
    };
  }, [projectId]);

  return state;
}

function apply(prev: LiveState, msg: EventMessage): LiveState {
  switch (msg.type) {
    case 'snapshot':
      return {
        ...prev,
        connected: true,
        project: msg.project,
        agents: msg.agents,
        board: undefined,
        generation: prev.generation + 1,
      };
    case 'project':
      return { ...prev, project: msg.project };
    case 'agent': {
      const exists = prev.agents.some((a) => a.id === msg.agent.id);
      const agents = exists
        ? prev.agents.map((a) => (a.id === msg.agent.id ? msg.agent : a))
        : [...prev.agents, msg.agent];
      return { ...prev, agents };
    }
    case 'agent-removed':
      return { ...prev, agents: prev.agents.filter((a) => a.id !== msg.id) };
    case 'board':
      return { ...prev, board: msg.board };
    case 'projects':
      return { ...prev, projects: msg.projects };
    default:
      return prev;
  }
}
