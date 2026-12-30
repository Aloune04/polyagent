import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';
import type { AgentInfo } from '@multi-ide/shared';
import { t } from '../lib/i18n';
import {
  BAR,
  OpenSpace,
  TABLE,
  WIDTH,
  type Actor,
  type Cat,
  type Goal,
  type Look,
  type Person,
  type Room,
} from '../lib/openSpace';
import { agentTone, type Tone } from './AgentStrip';
import {
  BarSprite,
  BoardSprite,
  CatSprite,
  ClockSprite,
  DeskSprite,
  LargeDeskSprite,
  LowTableSprite,
  MeetingSprite,
  PersonSprite,
  PlantSprite,
  RoomSprite,
  SofaSprite,
  TableTennisSprite,
  type Clothes,
  type Screen,
} from './OfficeSprites';
import './office.css';

/** One color per team, for the clothes. */
const TEAMS = ['#5b7cf0', '#2f9e74', '#cf5fb8', '#ef7f5a', '#2f9fc0', '#9a6be0'];
const ALONE = '#7b8294';
/** Moves a second: enough for someone who walks, little for the computer. */
const FRAME_MS = 50;
const PLANTS = [
  [134, 62],
  [204, 62],
  [276, 62],
  [342, 62],
  [448, 118],
  [450, 204],
];

/** Who looks after the skills: in the Direction tab, and in a project. */
const COACHES = ['responsable-competences', 'coach-competences'];

const leadsAll = (a: AgentInfo) => a.role?.leads === 'project' || a.role?.leads === 'direction';

function clothesOf(agent: AgentInfo): Clothes {
  if (agent.role?.leads === 'direction') return 'directeur';
  if (agent.role?.leads === 'project') return 'chef';
  return agent.role?.leads === 'team' ? 'equipe' : 'agent';
}

function goalOf(agent: AgentInfo, tone: Tone): Goal {
  if (agent.sleep === 'veille') return 'sleep';
  if (tone === 'waiting') return 'ask';
  if (tone === 'working' || tone === 'error') return 'desk';
  if (tone === 'ready') return 'deliver';
  return leadsAll(agent) ? 'desk' : 'roam';
}

function screenOf(agent: AgentInfo, tone: Tone): Screen {
  if (agent.sleep) return 'off';
  if (tone === 'error') return 'red';
  if (tone === 'working') return 'code';
  return agent.build.status === 'success' ? 'green' : 'off';
}

const doingOf = (agent: AgentInfo, tone: Tone): string | undefined =>
  tone === 'waiting' ? (agent.ask?.text ?? agent.activity.question) : agent.doing;

/** What floats over a head: only what asks for a look, or a talk. */
function bubbleOf(agent: AgentInfo, tone: Tone, look?: Look): string | undefined {
  // Not yet asleep on the way to the sofa.
  if (agent.sleep === 'veille') return look?.pose === 'walk' ? undefined : 'z z';
  if (tone === 'waiting') return doingOf(agent, tone) || '?';
  if (tone === 'error') return '!';
  if (tone === 'ready') return '✓';
  if (look?.coaching) return '1, 2, 3 !';
  return look?.talking ? '···' : undefined;
}

const lookOf = ({ pose, dir, cup, talking, playing, coaching }: Actor): Look => ({
  pose,
  dir,
  cup,
  talking,
  playing,
  coaching,
});
const sameLook = (a: Look | undefined, b: Look) =>
  a &&
  a.pose === b.pose &&
  a.dir === b.dir &&
  a.cup === b.cup &&
  a.talking === b.talking &&
  a.playing === b.playing &&
  a.coaching === b.coaching;

/** Moves the people of the room: their place goes straight to the page, only a new pose is drawn. */
function useOpenSpace(
  people: Person[],
  stage: RefObject<HTMLDivElement | null>,
  /** The height of the room that would fill the page. */
  wanted: number,
) {
  const [space] = useState(
    () =>
      new OpenSpace(Math.random, window.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
  );
  const [room, setRoom] = useState<Room>(() => space.set(people));
  const [looks, setLooks] = useState<Record<string, Look>>({});
  const [cat, setCat] = useState<Cat>(() => space.cat);
  const key = JSON.stringify(people);

  // Before the page is painted: without a place yet, the people of another project would all show
  // at the door for an instant.
  useLayoutEffect(() => {
    setRoom(space.set(JSON.parse(key) as Person[], wanted));
  }, [space, key, wanted]);

  useLayoutEffect(() => {
    const drawn: Record<string, Look> = {};
    let drawnCat = '';
    const draw = () => {
      let changed = false;
      const { cat } = space;
      const walker = stage.current?.querySelector<HTMLElement>('.office-cat');
      walker?.style.setProperty('--x', cat.x.toFixed(2));
      walker?.style.setProperty('--y', cat.y.toFixed(2));
      if (walker) walker.style.zIndex = String(Math.round(cat.y));
      const catLook = `${cat.dir} ${cat.walks} ${cat.asleep}`;
      if (catLook !== drawnCat) setCat(cat);
      drawnCat = catLook;
      for (const actor of space.actors) {
        const element = stage.current?.querySelector<HTMLElement>(
          `[data-office-agent="${actor.id}"]`,
        );
        if (element) {
          element.style.setProperty('--x', actor.x.toFixed(2));
          element.style.setProperty('--y', actor.y.toFixed(2));
          element.style.zIndex = String(Math.round(actor.y));
        }
        const look = lookOf(actor);
        if (sameLook(drawn[actor.id], look)) continue;
        drawn[actor.id] = look;
        changed = true;
      }
      if (changed) setLooks({ ...drawn });
    };
    draw();
    let last = performance.now();
    // Not called while the page is hidden: nobody walks for nothing.
    let frame = requestAnimationFrame(function move(now) {
      frame = requestAnimationFrame(move);
      if (now - last < FRAME_MS) return;
      space.step(Math.min(0.25, (now - last) / 1000));
      last = now;
      draw();
    });
    return () => cancelAnimationFrame(frame);
  }, [space, stage, room]);

  return { space, room, looks, cat };
}

/** The height of the room, in squares, that fills the frame. */
function useWantedHeight(frame: RefObject<HTMLDivElement | null>): number {
  const [wanted, setWanted] = useState(0);
  useEffect(() => {
    if (!frame.current) return;
    const observer = new ResizeObserver(([{ contentRect }]) => {
      if (contentRect.width > 0) {
        setWanted(Math.floor((WIDTH * contentRect.height) / contentRect.width));
      }
    });
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, [frame]);
  return wanted;
}

/** Minutes since midnight, for the clock and the light. */
function useMinutes(): number {
  const read = () => new Date().getHours() * 60 + new Date().getMinutes();
  const [minutes, setMinutes] = useState(read);
  useEffect(() => {
    const timer = setInterval(() => setMinutes(read()), 15_000);
    return () => clearInterval(timer);
  }, []);
  return minutes;
}

const at = (x: number, y: number): CSSProperties =>
  ({ '--x': x, '--y': y, zIndex: Math.round(y) }) as CSSProperties;

interface Props {
  agents: AgentInfo[];
  selectedId?: string;
  onSelect: (agent: AgentInfo) => void;
  empty: ReactNode;
  /** The terminal of the chosen agent, beside the office. */
  children?: ReactNode;
}

/**
 * « Bureau » (ADR-0099): the agents as people in one open space, instead of the grid of terminals.
 * What they do says something true about their agent; only those at rest walk about.
 */
export function OfficeView(props: Props) {
  if (props.agents.length === 0) return <div className="empty">{props.empty}</div>;
  return <Office {...props} />;
}

/** Who it is and what they do, for the one the mouse is on. */
function About({ agent }: { agent: AgentInfo }) {
  const { tone, label } = agentTone(agent);
  const doing = doingOf(agent, tone);
  return (
    <div className="office-about" data-testid="office-about" data-tone={tone} aria-hidden>
      <strong>{agent.name}</strong>
      {agent.role && <span>{agent.role.name}</span>}
      <span className="office-about-doing">
        {doing ? t('{name} : {label}', { name: label, label: doing }) : label}
      </span>
    </div>
  );
}

function Office({ agents, selectedId, onSelect, children }: Props) {
  // Each keeps the same desk, next to the team.
  const seated = useMemo(() => {
    const sorted = [...agents].sort((a, b) => a.createdAt - b.createdAt);
    const teams = [...new Set(sorted.map((a) => a.role?.team?.id))];
    return sorted.sort((a, b) => teams.indexOf(a.role?.team?.id) - teams.indexOf(b.role?.team?.id));
  }, [agents]);
  const teams = [...new Set(seated.flatMap((a) => a.role?.team?.id ?? []))];
  const colorOf = (a: AgentInfo) =>
    a.role?.team ? TEAMS[teams.indexOf(a.role.team.id) % TEAMS.length] : ALONE;
  const stage = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const wanted = useWantedHeight(frame);
  const { space, room, looks, cat } = useOpenSpace(
    seated.map((a) => ({
      id: a.id,
      leads: leadsAll(a),
      coach: COACHES.includes(a.role?.id ?? ''),
      goal: goalOf(a, agentTone(a).tone),
    })),
    stage,
    wanted,
  );
  const minutes = useMinutes();
  const night = minutes < 7 * 60 || minutes >= 20 * 60;
  const counts = (['working', 'waiting', 'error', 'ready'] as const)
    .map((tone) => agents.filter((a) => !a.sleep && agentTone(a).tone === tone).length)
    .join(',');
  // Who the mouse or the keyboard is on: what they do is written at the bottom of the room.
  const [pointed, setPointed] = useState<string>();
  const shown = agents.find((a) => a.id === pointed);

  // On a phone, the terminal is under the office: choosing someone goes to it.
  const terminal = useRef<HTMLElement>(null);
  const before = useRef(selectedId);
  useEffect(() => {
    if (selectedId && selectedId !== before.current) {
      terminal.current?.scrollIntoView({ block: 'nearest' });
    }
    before.current = selectedId;
  }, [selectedId]);

  return (
    <div className="office" data-testid="office">
      <div className="office-frame" ref={frame}>
        <div
          className="office-stage"
          ref={stage}
          style={{ '--w': WIDTH, '--h': room.height } as CSSProperties}
        >
          <RoomSprite width={WIDTH} height={room.height} night={night} rug={room.meeting?.y} />
          <span className="office-thing office-board" style={at(61, 36)}>
            <BoardSprite counts={counts} />
          </span>
          <span className="office-thing office-clock" style={at(138, 26)}>
            <ClockSprite minutes={minutes} />
          </span>
          {[
            ...PLANTS,
            ...(room.meeting ? [36, 290, 424].map((x) => [x, room.meeting!.y]) : []),
          ].map(([x, y]) => (
            <span key={`${x}-${y}`} className="office-thing office-plant" style={at(x, y)}>
              <PlantSprite />
            </span>
          ))}
          <span className="office-thing office-sofa" style={at(394, 149)}>
            <SofaSprite />
          </span>
          <span className="office-thing office-table" style={at(394, 184)}>
            <LowTableSprite />
          </span>
          {room.meeting && (
            <span
              className="office-thing office-meeting"
              style={at(room.meeting.x, room.meeting.y)}
            >
              <MeetingSprite />
            </span>
          )}
          <span className="office-thing office-cat">
            <CatSprite dir={cat.dir} walks={cat.walks} asleep={cat.asleep} />
          </span>
          {night && <span className="office-night" />}
          {room.table && (
            <span className="office-thing office-tennis" style={at(TABLE.x, TABLE.y)}>
              <TableTennisSprite played={Object.values(looks).some((l) => l.playing)} />
            </span>
          )}
          {room.table && (
            <span className="office-thing office-bar" style={at(BAR.x, BAR.y)}>
              <BarSprite />
            </span>
          )}
          {room.desks.map((desk) => {
            const agent = agents.find((a) => a.id === desk.id);
            if (!agent) return null;
            return desk.large ? (
              <span
                key={desk.id}
                className="office-thing office-large-desk"
                style={at(desk.x, desk.y + 19)}
              >
                <LargeDeskSprite />
                <span className="person-name">{agent.name}</span>
              </span>
            ) : (
              <span
                key={desk.id}
                className="office-thing office-desk"
                style={at(desk.x, desk.y + 16)}
              >
                <DeskSprite id={desk.id} screen={screenOf(agent, agentTone(agent).tone)} />
              </span>
            );
          })}
          {seated.map((agent) => {
            const { tone, label } = agentTone(agent);
            const look = looks[agent.id];
            const seat = room.seats.get(agent.id);
            const said = bubbleOf(agent, tone, look);
            return (
              <button
                key={agent.id}
                type="button"
                className="office-thing person"
                data-office-agent={agent.id}
                data-tone={tone}
                data-pose={look?.pose}
                data-clothes={clothesOf(agent)}
                style={
                  {
                    '--team': colorOf(agent),
                    // Kept once they walk: taken away, it would erase the place `draw` wrote.
                    ...(seat ? at(seat.x, seat.y) : {}),
                  } as CSSProperties
                }
                aria-pressed={agent.id === selectedId}
                aria-label={t('{name} : {label}', { name: agent.name, label })}
                onPointerEnter={() => {
                  space.hold(agent.id, true);
                  setPointed(agent.id);
                }}
                onPointerLeave={() => {
                  space.hold(agent.id, false);
                  setPointed(undefined);
                }}
                onFocus={() => setPointed(agent.id)}
                onBlur={() => setPointed(undefined)}
                onClick={() => onSelect(agent)}
              >
                {said && (
                  <span className="person-bubble" aria-hidden>
                    {said}
                  </span>
                )}
                {look && (
                  <PersonSprite
                    {...look}
                    id={agent.id}
                    clothes={clothesOf(agent)}
                    color={colorOf(agent)}
                    handUp={tone === 'waiting' && look.pose !== 'walk'}
                    typing={tone === 'working' && look.pose !== 'walk'}
                    asleep={agent.sleep === 'veille' && look.pose !== 'walk'}
                    folder={tone === 'ready'}
                  />
                )}
                <span className="person-name">{agent.name}</span>
              </button>
            );
          })}
        </div>
        {shown && <About agent={shown} />}
      </div>
      {children && (
        <aside className="office-terminal" ref={terminal}>
          {children}
        </aside>
      )}
    </div>
  );
}
