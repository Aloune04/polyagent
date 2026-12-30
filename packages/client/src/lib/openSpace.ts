// The open space of the office view (ADR-0099): where things are, and who walks where. No DOM here.
// Lengths are in squares of the drawing; a place is where the feet are.

export type Direction = 'front' | 'back' | 'left' | 'right';

export interface Point {
  x: number;
  y: number;
  /** The aisle this point is reached from: its height in the room. */
  lane: number;
}
export interface Place extends Point {
  key: string;
  dir: Direction;
  pose: 'sit' | 'sofa' | 'stand' | 'bar';
  /** Points to go through between the aisle and here, around a piece of furniture. */
  via?: Point[];
}

/** What someone does, from what their agent really does. */
export type Goal = 'desk' | 'ask' | 'deliver' | 'sleep' | 'roam';

export interface Person {
  id: string;
  /** Has the large desk: the directeur, or the chef de projet. */
  leads: boolean;
  /** Looks after the skills of the agents: watches the one who trains. */
  coach?: boolean;
  goal: Goal;
}

export const WIDTH = 460;
export const DESK = { width: 34, depth: 14 };
const COLUMNS = 7;
const COLUMN = 44;
const ROW = 52;
const FIRST_COLUMN = 38;
const FIRST_ROW = 122;
/** The aisle at the back of the room, in front of the large desk, the windows and the coffee. */
export const BACK_LANE = 104;
/** The two ways between the aisles. */
const CORRIDORS = [10, 342];

export interface Room {
  height: number;
  /** Top of the desk of each person who has one, and whether it is a large one. */
  desks: { id: string; x: number; y: number; large: boolean }[];
  /** The place of each person at their desk. */
  seats: Map<string, Place>;
  /** The table tennis, where the second row of desks is not needed. */
  table: boolean;
  /** The meeting table, where the page leaves enough floor under the desks. */
  meeting?: { x: number; y: number };
}
/** Floor added at most to fill a page higher than the room, and what a meeting table needs. */
const MORE_FLOOR = 190;
const MEETING_FLOOR = 50;

/**
 * Everyone has a desk; the room grows with a row of desks more every seven people, and with the page
 * (`wanted`: the height that fills it).
 */
export function furnish(people: Pick<Person, 'id' | 'leads'>[], wanted = 0): Room {
  const leaders = people.filter((p) => p.leads);
  const others = people.filter((p) => !p.leads);
  const seats = new Map<string, Place>();
  const desks: Room['desks'] = [];
  leaders.forEach(({ id }, i) => {
    const x = 60 + i * 74;
    desks.push({ id, x, y: 74, large: true });
    seats.set(id, {
      key: `seat-${id}`,
      x,
      y: 80,
      lane: BACK_LANE,
      dir: 'front',
      pose: 'stand',
      via: [{ x: x + 34, y: 80, lane: BACK_LANE }],
    });
  });
  others.forEach(({ id }, i) => {
    const x = FIRST_COLUMN + (i % COLUMNS) * COLUMN;
    const y = FIRST_ROW + Math.floor(i / COLUMNS) * ROW;
    desks.push({ id, x, y, large: false });
    seats.set(id, { key: `seat-${id}`, x, y: y + 28, lane: y + 42, dir: 'back', pose: 'sit' });
  });
  const rows = Math.max(2, Math.ceil(others.length / COLUMNS));
  const needed = FIRST_ROW + rows * ROW + 12;
  const height = Math.max(needed, Math.min(Math.floor(wanted), needed + MORE_FLOOR));
  const more = height - needed;
  const meeting =
    more >= MEETING_FLOOR ? { x: TABLE.x, y: needed + Math.round(more / 2) + 12 } : undefined;
  return { height, desks, seats, table: others.length <= COLUMNS, meeting };
}

const stand = (key: string, x: number, y: number, lane: number, dir: Direction): Place => ({
  key,
  x,
  y,
  lane,
  dir,
  pose: 'stand',
});

export const COFFEE = [364, 388, 412].map((x, i) => stand(`coffee-${i}`, x, 74, BACK_LANE, 'back'));
const WINDOWS = [176, 246, 316].map((x, i) => stand(`window-${i}`, x, 66, BACK_LANE, 'back'));
/** Two people face each other. */
const TALKS: [Place, Place][] = [
  [200, 82, BACK_LANE],
  [270, 90, BACK_LANE],
  [366, 206, 206],
  [410, 214, 214],
].map(([x, y, lane], i) => [
  stand(`talk-${i}-0`, x, y, lane, 'right'),
  stand(`talk-${i}-1`, x + 18, y, lane, 'left'),
]);
/** One at each end of the table tennis, reached from the front. */
export const TABLE = { x: 190, y: 212 };
const PLAYERS: [Place, Place] = [
  stand('talk-pong-0', TABLE.x - 44, TABLE.y - 1, 226, 'right'),
  stand('talk-pong-1', TABLE.x + 44, TABLE.y - 1, 226, 'left'),
];
/** One at each end of the meeting table. */
const meeting = ({ x, y }: { x: number; y: number }): [Place, Place] => [
  stand('talk-meeting-0', x - 40, y - 3, y + 10, 'right'),
  stand('talk-meeting-1', x + 40, y - 3, y + 10, 'left'),
];
/** The pull-up bar, where the second row of desks is not needed, and where the coach watches. */
export const BAR = { x: 64, y: 214 };
const TRAINING: Place = {
  ...stand('gym-0', BAR.x, BAR.y - 8, 226, 'front'),
  pose: 'bar',
};
const COACHING = stand('gym-1', BAR.x - 36, BAR.y, 226, 'right');
export const SOFA = [374, 394, 414].map((x, i): Place => ({
  key: `sofa-${i}`,
  x,
  y: 152,
  lane: 160,
  dir: 'front',
  pose: 'sofa',
}));
const QUEUE = [44, 62, 80, 98, 116].map((x, i) =>
  stand(`queue-${i}`, x, BACK_LANE, BACK_LANE, 'back'),
);
/** Where the cat goes: the rugs, the light of the windows, and under the table tennis if any. */
export const CAT_SPOTS = [
  [132, BACK_LANE],
  [300, BACK_LANE],
  [362, 197],
  [426, 197],
].map(([x, y], i) => stand(`cat-${i}`, x, y, y, 'right'));
const CAT_LOW_SPOTS = [112, 262].map((x, i) => stand(`cat-low-${i}`, x, 228, 228, 'right'));
/** Where someone new comes in. */
export const DOOR = stand('door', 10, 60, BACK_LANE, 'front');

/** The way from one point to a place, by the aisles: never through a desk. */
export function way(from: Point & { via?: Point[] }, to: Place): Point[] {
  const points: Point[] = [...(from.via ?? [])].reverse();
  const start = points.at(-1) ?? from;
  points.push({ x: start.x, y: from.lane, lane: from.lane });
  if (from.lane !== to.lane) {
    const end = to.via?.[0] ?? to;
    const cost = (c: number) => Math.abs(start.x - c) + Math.abs(end.x - c);
    const corridor = CORRIDORS.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    points.push({ x: corridor, y: from.lane, lane: from.lane });
    points.push({ x: corridor, y: to.lane, lane: to.lane });
  }
  points.push({ x: (to.via?.[0] ?? to).x, y: to.lane, lane: to.lane });
  return [...points, ...(to.via ?? []), to];
}

export interface Look {
  pose: 'walk' | Place['pose'];
  dir: Direction;
  cup: boolean;
  /** With someone: a talk, or a game at the table. */
  talking: boolean;
  playing: boolean;
  /** Counts the pull-ups of someone. */
  coaching: boolean;
}
export interface Actor extends Look {
  id: string;
  x: number;
  y: number;
}
export interface Cat {
  x: number;
  y: number;
  dir: Direction;
  walks: boolean;
  asleep: boolean;
}
interface Walker extends Actor {
  goal: Goal;
  coach: boolean;
  at: Place;
  route: Point[];
  /** When someone at rest goes and does something else. */
  until: number;
  held: boolean;
}

/** Squares a second: a stroll, or someone who is waited for. */
const STROLL = 24;
const HURRY = 60;
const CAT = 30;

/**
 * The people of the room. `step` moves them; what they do comes from their agents, and only those
 * at rest choose by themselves: a coffee, a talk, a look outside.
 */
export class OpenSpace {
  private readonly walkers = new Map<string, Walker>();
  private room: Room = furnish([]);
  private clock = 0;
  private catSleeps = true;
  private readonly walkingCat: Walker = {
    ...CAT_SPOTS[2],
    ...{ id: '', pose: 'stand', goal: 'roam', at: CAT_SPOTS[2], route: [], until: 8 },
    ...{ cup: false, talking: false, playing: false, held: false },
    ...{ coach: false, coaching: false },
  };

  /** `still`: no movement (less motion asked): everyone is at once where they go. */
  constructor(
    private readonly random: () => number = Math.random,
    private readonly still = false,
  ) {}

  get actors(): Actor[] {
    return [...this.walkers.values()];
  }

  /** The cat of the office: it belongs to no agent, and says nothing about them. */
  get cat(): Cat {
    const { x, y, dir, route } = this.walkingCat;
    const walks = route.length > 0;
    return { x, y, dir, walks, asleep: this.catSleeps && !walks };
  }

  set(people: Person[], wanted = 0): Room {
    // The page opens, or shows another project: they are already in the room, nobody comes in.
    const first = !people.some((p) => this.walkers.has(p.id));
    this.room = furnish(people, wanted);
    const known = new Set(people.map((p) => p.id));
    for (const id of this.walkers.keys()) if (!known.has(id)) this.walkers.delete(id);
    for (const { id, goal, coach = false } of people) {
      const seat = this.room.seats.get(id)!;
      const walker = this.walkers.get(id);
      if (!walker) {
        const from = first || this.still ? seat : DOOR;
        const { x, y, dir, pose } = from;
        const fresh: Walker = {
          ...{ id, x, y, dir, pose, goal, at: from, route: [], until: 0 },
          ...{ cup: false, talking: false, playing: false, held: false },
          ...{ coach, coaching: false },
        };
        this.walkers.set(id, fresh);
        this.send(fresh, this.placeFor(fresh), first);
        // Not all still, then all leaving at once, when the page opens.
        if (first && fresh.pose !== 'bar') fresh.until = this.clock + this.random() * 5;
      } else if (walker.goal !== goal || this.moved(walker, seat) || this.gone(walker)) {
        walker.goal = goal;
        this.send(walker, this.placeFor(walker));
      }
    }
    return this.room;
  }

  /** Someone the mouse is on stays there, to be clicked. */
  hold(id: string, held: boolean): void {
    const walker = this.walkers.get(id);
    if (walker) walker.held = held;
  }

  step(seconds: number): void {
    this.clock += seconds;
    for (const walker of this.walkers.values()) {
      if (walker.held && walker.goal === 'roam') continue;
      if (walker.route.length > 0) {
        this.walk(walker, seconds * (walker.goal === 'roam' ? STROLL : HURRY));
      } else if (walker.goal === 'roam' && this.clock > walker.until && !this.awaited(walker)) {
        walker.cup = walker.at.key.startsWith('coffee') || (walker.cup && this.random() < 0.6);
        this.send(walker, this.pastime(walker));
      }
    }
    for (const walker of this.walkers.values()) {
      const together = this.talks(walker);
      walker.playing = together && walker.at.key.startsWith('talk-pong');
      walker.talking = together && !walker.playing;
      walker.coaching = walker.at === COACHING && walker.route.length === 0 && this.trains();
    }
    this.stepCat(seconds);
  }

  private stepCat(seconds: number): void {
    const cat = this.walkingCat;
    if (this.still) return;
    if (cat.route.length > 0) {
      this.walk(cat, seconds * CAT);
      if (cat.route.length === 0) {
        this.catSleeps = this.random() < 0.6;
        cat.until = this.clock + (this.catSleeps ? 25 : 6) + this.random() * 15;
      }
    } else if (this.clock > cat.until) {
      // The low spots are where a third row of desks would be.
      const spots = [...CAT_SPOTS, ...(this.room.table ? CAT_LOW_SPOTS : [])];
      const others = spots.filter((p) => p.key !== cat.at.key);
      this.send(cat, others[Math.floor(this.random() * others.length)]);
    }
  }

  /** The room was furnished again: their own desk is elsewhere. */
  private moved(walker: Walker, seat: Place): boolean {
    return walker.at.key === seat.key && (walker.at.x !== seat.x || walker.at.y !== seat.y);
  }

  /** What they were at is not in the room any more, or not there. */
  private gone(walker: Walker): boolean {
    if (walker.at.key.startsWith('gym')) return !this.room.table;
    if (!/^talk-(pong|meeting)/.test(walker.at.key)) return false;
    const place = this.pairs()
      .flat()
      .find((p) => p.key === walker.at.key);
    return !place || place.y !== walker.at.y;
  }

  /** Where two people can be together. */
  private pairs(): [Place, Place][] {
    return [
      ...(this.room.table ? [PLAYERS] : []),
      ...(this.room.meeting ? [meeting(this.room.meeting)] : []),
      ...TALKS,
    ];
  }

  private free(places: Place[], walker: Walker): Place[] {
    const taken = new Set(
      [...this.walkers.values()].filter((w) => w !== walker).map((w) => w.at.key),
    );
    return places.filter((p) => !taken.has(p.key));
  }

  private placeFor(walker: Walker): Place {
    const seat = this.room.seats.get(walker.id)!;
    if (walker.goal === 'desk') return seat;
    if (walker.goal === 'roam') return this.pastime(walker);
    if (walker.goal === 'sleep') return this.free(SOFA, walker)[0] ?? seat;
    // The one who leads answers from the large desk.
    if (seat.dir === 'front') return seat;
    const beside = stand(`ask-${walker.id}`, seat.x, seat.lane - 4, seat.lane, 'front');
    if (walker.goal === 'ask') return beside;
    return this.free(QUEUE, walker)[0] ?? beside;
  }

  private pastime(walker: Walker): Place {
    const seat = this.room.seats.get(walker.id)!;
    const pick = (places: Place[]) => places[Math.floor(this.random() * places.length)];
    const elsewhere = (places: Place[]) =>
      this.free(places, walker).filter((p) => p.key !== walker.at.key);
    if (this.room.table && walker.coach && this.trains()) {
      if (walker.at !== COACHING) return COACHING;
    } else if (this.room.table && !walker.coach && this.random() < 0.12) {
      const [bar] = elsewhere([TRAINING]);
      if (bar) return bar;
    }
    // Someone waits for company: a talk needs two.
    const pairs = this.pairs();
    const company = pairs
      .filter((pair) => this.free(pair, walker).length === 1)
      .flatMap((pair) => elsewhere(pair));
    const chance = this.random();
    if (company.length > 0 && chance < 0.6) return pick(company);
    const choices =
      chance < 0.4
        ? COFFEE
        : chance < 0.75
          ? pairs.map(([one]) => one)
          : chance < 0.86
            ? WINDOWS
            : chance < 0.95
              ? SOFA
              : [seat];
    return pick(elsewhere(choices)) ?? seat;
  }

  private send(walker: Walker, to: Place, now = false): void {
    // On the way already: from the next point, which is on an aisle or is a place.
    const from: Point & { via?: Point[] } = walker.route[0] ?? walker.at;
    const onTheWay = walker.route.slice(0, 1);
    walker.at = to;
    if (now || this.still) {
      walker.route = [];
      Object.assign(walker, { x: to.x, y: to.y });
      this.arrive(walker);
      return;
    }
    walker.route = [...onTheWay, ...way(from, to)];
    walker.pose = 'walk';
    if (walker.goal !== 'roam') walker.cup = false;
  }

  private arrive(walker: Walker): void {
    walker.pose = walker.at.pose;
    walker.dir = walker.at.dir;
    walker.until = this.clock + (walker.pose === 'bar' ? 14 : 4) + this.random() * 6;
    // The one who waited stays as long as the one who comes.
    const partner = this.partner(walker);
    if (partner && partner.route.length === 0) partner.until = walker.until;
  }

  private walk(walker: Walker, squares: number): void {
    let left = squares;
    while (left > 0 && walker.route.length > 0) {
      const [next] = walker.route;
      const dx = next.x - walker.x;
      const dy = next.y - walker.y;
      const far = Math.hypot(dx, dy);
      if (far > 0) {
        walker.dir =
          Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'front' : 'back';
      }
      if (far <= left) {
        walker.x = next.x;
        walker.y = next.y;
        walker.route.shift();
        left -= far;
      } else {
        walker.x += (dx / far) * left;
        walker.y += (dy / far) * left;
        left = 0;
      }
    }
    if (walker.route.length === 0) this.arrive(walker);
  }

  /** Someone is at the bar, or goes to it. */
  private trains(): boolean {
    return [...this.walkers.values()].some((w) => w.at === TRAINING);
  }

  /** Who else is, or goes, at the other place of the pair. */
  private partner(walker: Walker): Walker | undefined {
    const spot = /^(talk-\w+)-/.exec(walker.at.key)?.[1];
    if (!spot) return undefined;
    return [...this.walkers.values()].find((w) => w !== walker && w.at.key.startsWith(`${spot}-`));
  }

  /** Someone is on the way to join them, or still at the bar they watch. */
  private awaited(walker: Walker): boolean {
    if (walker.at === COACHING) return this.trains();
    return (this.partner(walker)?.route.length ?? 0) > 0;
  }

  private talks(walker: Walker): boolean {
    return walker.route.length === 0 && this.partner(walker)?.route.length === 0;
  }
}
