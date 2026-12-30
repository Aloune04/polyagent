/**
 * The factory at the bottom of the welcome screen (ADR-0093): the logo as a factory made of grains.
 * Sand (ideas) flies into its hopper, projects come out on a belt and fall back into sand. The
 * pointer digs the sand and pushes the grains. Drawn here only: no image, no library. With the
 * sound on, all of it plays (ADR-0094).
 */

import type { FactoryBand } from './music';

interface Grain {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
}
/** A grain that comes back to its place. */
interface Held extends Grain {
  homeX: number;
  homeY: number;
  /** Window of the factory it belongs to, 1 to 4; 0 elsewhere. */
  pane: number;
}
/** A grain in the air: falling, or flying to the hopper. */
interface Flying extends Grain {
  rising: boolean;
}
interface Job {
  x: number;
  grains: { grain: Held; dx: number; dy: number }[];
}
/** A note of music out of the chimney. */
interface Puff {
  x: number;
  y: number;
  alpha: number;
  color: string;
}

/** Side of a grain, in pixels. */
const G = 4;
const WIDTH = 148;
const HEIGHT = 140;
/** Grains a project is made of, at most. */
const PROJECT_GRAINS = 77;
const PUSH_RADIUS = 62;
const DIG_RADIUS = 34;
const FRAME = 1000 / 60;
/** Frames a window stays lit: also the time between two notes. */
const LIT = 42;

const BLUE = '#6c8cff';
const GREEN = '#3fb68b';
const GOLD = '#e0a43a';
const DIM = '#4a5fb0';
const WALL = '#2b3346';
const EDGE = '#46526e';
const BELT = '#5a6580';
const SAND = ['#d9b679', '#cfa868', '#e3c58e', '#c49a5a'];
const INK: Record<string, string> = { b: BLUE, g: GREEN, o: GOLD, w: '#eef1f8' };

/** The projects that come out: a shop, a game, music, a dashboard, a message. */
const PROJECTS = [
  '.bwbwbwbwb. bbwbwbwbwbb .wwwwwwwww. .wbbbwwggw. .wbbbwwggw. .wbbbwwggw. .wwwwwwggw.',
  '..ggggggg.. .ggggggggg. ggwggggogog gwwwggggogg ggwggggogog ggggggggggg ggg.....ggg',
  '...oooooooo ...oooooooo ...o......o ...o......o ...o......o .ooo....ooo .ooo....ooo',
  'wwwwwwwwwww wbbwwwwwwww wwwwwwwwgww wwwwowwwgww wwbwowwwgww wwbwowbwgww wwwwwwwwwww',
  'bbbbbbbbbbb bwbbbbbbbwb bbwbbbbbwbb bbbwbbbwbbb bbbbwbwbbbb bbbbbwbbbbb bbbbbbbbbbb',
].map((shape) => shape.split(' '));

const between = (a: number, b: number) => a + Math.random() * (b - a);
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const sand = () => SAND[Math.floor(Math.random() * SAND.length)] ?? BELT;

/** Color and window of the factory at a point, counted from its top left corner. */
function factoryAt(x: number, y: number): [color: string, pane: number] | undefined {
  if (x >= 0 && x < WIDTH && y >= 0) {
    const left = x >= 20 && x < 68;
    const right = x >= 80 && x < 128;
    const up = y >= 20 && y < 60;
    const down = y >= 72 && y < 112;
    if (left && up) return [BLUE, 1];
    if (right && up) return [GREEN, 2];
    if (left && down) return [GOLD, 3];
    if (right && down) return [DIM, 4];
    return [x < G || x >= WIDTH - G ? EDGE : WALL, 0];
  }
  if (y < 0 && x >= 0 && x < 108) {
    const tooth = x % 36;
    return -y <= 28 * (1 - tooth / 36) ? [tooth < G ? EDGE : WALL, 0] : undefined;
  }
  if (y < 0 && x >= 116 && x < 136) return [y < -56 ? GOLD : EDGE, 0];
  if (x < 0 && y >= 12 && y < 60) {
    const edge = -52 + (y - 12) * 0.8;
    return x >= edge ? [x < edge + G || y < 16 ? BELT : EDGE, 0] : undefined;
  }
  return undefined;
}

function held(x: number, y: number, color: string, pane = 0): Held {
  return { x, y, vx: 0, vy: 0, homeX: x, homeY: y, color, pane };
}

/** Starts the factory on a canvas, with its band once the sound is on; returns what stops it. */
export function startFactory(
  canvas: HTMLCanvasElement,
  band: { readonly current: FactoryBand | undefined },
): () => void {
  const context = canvas.getContext('2d');
  if (!context) return () => {};
  const ctx = context;
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const pointer = { x: -999, y: -999, vx: 0, vy: 0, there: false };

  let width = 0;
  let height = 0;
  /** The sand: one pile of colors per column, from the ground up. */
  let piles: string[][] = [];
  let factory: Held[] = [];
  let flying: Flying[] = [];
  let jobs: Job[] = [];
  let puffs: Puff[] = [];
  let left = 0;
  let top = 0;
  let beltY = 0;
  let beltEnd = 0;
  /** Sand swallowed and not yet made into a project. */
  let stock = 0;
  let made = 0;
  let tick = 0;

  function setup(): void {
    const density = Math.min(window.devicePixelRatio || 1, 2);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = width * density;
    canvas.height = height * density;
    ctx.setTransform(density, 0, 0, density, 0, 0);
    piles = Array.from({ length: Math.ceil(width / G) }, (_, i) =>
      Array.from({ length: Math.round(11 + 4 * Math.sin(i / 23) + 3 * Math.sin(i / 9 + 2)) }, sand),
    );
    left = Math.round(Math.max(60, width * 0.34 - WIDTH / 2) / G) * G;
    top = Math.round((height - 36 - HEIGHT) / G) * G;
    beltY = top + 96;
    beltEnd = Math.min(width - 40, left + WIDTH + Math.min(380, width * 0.4));
    factory = [];
    flying = [];
    jobs = [];
    puffs = [];
    stock = PROJECT_GRAINS;
    for (let y = -64; y < HEIGHT; y += G) {
      for (let x = -52; x < WIDTH; x += G) {
        const at = factoryAt(x, y);
        if (at) factory.push(held(left + x, top + y, ...at));
      }
    }
    for (let x = left + WIDTH, i = 0; x < beltEnd; x += G, i++) {
      factory.push(held(x, beltY, BELT));
      if (i % 3) factory.push(held(x, beltY + G, EDGE));
    }
    for (const foot of [left + WIDTH + 60, beltEnd - 40]) {
      for (let y = beltY + 2 * G; y < height - 24; y += G) {
        factory.push(held(foot, y, EDGE), held(foot + G, y, EDGE));
      }
    }
  }

  const surface = (pile: string[]) => height - pile.length * G;

  /** The pointer pushes a grain aside and drags it along. */
  function push(grain: Grain): void {
    const dx = grain.x - pointer.x;
    const dy = grain.y - pointer.y;
    const distance = Math.hypot(dx, dy) || 1;
    if (distance > PUSH_RADIUS) return;
    const force = 1 - distance / PUSH_RADIUS;
    grain.vx += (dx / distance) * force * 2.6 + pointer.vx * force * 0.16;
    grain.vy += (dy / distance) * force * 2.6 + pointer.vy * force * 0.16;
  }

  function comeBack(grain: Held, strength: number): void {
    push(grain);
    grain.vx = (grain.vx + (grain.homeX - grain.x) * strength) * 0.86;
    grain.vy = (grain.vy + (grain.homeY - grain.y) * strength) * 0.86;
    grain.x += grain.vx;
    grain.y += grain.vy;
  }

  function dig(): void {
    const before = flying.length;
    throwSand();
    if (flying.length > before) band.current?.sand(clamp(pointer.x / width, 0, 1));
  }

  function throwSand(): void {
    if (Math.hypot(pointer.vx, pointer.vy) <= 0.6) return;
    const from = Math.max(0, Math.floor((pointer.x - DIG_RADIUS) / G));
    const to = Math.min(piles.length, (pointer.x + DIG_RADIUS) / G);
    for (let i = from; i < to; i++) {
      const pile = piles[i];
      if (!pile) continue;
      const dx = i * G - pointer.x;
      const bottom = pointer.y + Math.sqrt(Math.max(0, DIG_RADIUS ** 2 - dx * dx));
      for (let n = 0; n < 4 && pile.length > 1; n++) {
        const y = surface(pile);
        if (y >= bottom || y <= pointer.y - DIG_RADIUS) break;
        flying.push({
          x: i * G,
          y,
          vx: pointer.vx * 0.3 + dx * 0.03 + between(-0.8, 0.8),
          vy: Math.min(0, pointer.vy * 0.25) - between(0.6, 3),
          color: pile.pop() ?? BELT,
          rising: false,
        });
      }
    }
  }

  /** The sand slides until its slope holds. */
  function slide(): void {
    for (let pass = 0; pass < 2; pass++) {
      for (let n = 0; n < piles.length; n++) {
        const i = (tick + pass) % 2 ? n : piles.length - 1 - n;
        const side = Math.random() < 0.5 ? 1 : -1;
        const pile = piles[i];
        const lower = [piles[i + side], piles[i - side]].find(
          (next) => pile && next && pile.length - next.length > 2,
        );
        const color = lower && pile?.pop();
        if (color) lower.push(color);
      }
    }
  }

  /** A grain of sand rises to the hopper, from the highest pile of a few. */
  function swallow(): void {
    const some = Array.from({ length: 6 }, () => Math.floor(Math.random() * piles.length));
    const best = some.reduce((a, b) => ((piles[b]?.length ?? 0) > (piles[a]?.length ?? 0) ? b : a));
    const pile = piles[best];
    if (!pile || pile.length <= 5) return;
    const y = surface(pile);
    const color = pile.pop() ?? BELT;
    flying.push({ x: best * G, y, vx: 0, vy: -between(2, 5), color, rising: true });
  }

  /** Moves a grain in the air; false once it landed or was swallowed. */
  function fly(grain: Flying): boolean {
    push(grain);
    if (grain.rising) {
      const dx = left - 30 - grain.x;
      const dy = top - 22 - grain.y;
      const distance = Math.hypot(dx, dy) || 1;
      if (Math.abs(dx) < 16 && distance < 46 && grain.y < top + 14) {
        stock++;
        return false;
      }
      grain.vx = (grain.vx + (dx / distance) * 0.32) * 0.965;
      grain.vy = (grain.vy + (dy / distance) * 0.32) * 0.965;
    } else {
      grain.vy += 0.26;
      grain.vx *= 0.992;
    }
    grain.x += grain.vx;
    grain.y += grain.vy;
    if (grain.x < 0 || grain.x > width - G) {
      grain.x = clamp(grain.x, 0, width - G);
      grain.vx *= -0.4;
    }
    if (grain.rising) {
      grain.y = Math.min(grain.y, height);
      return true;
    }
    const pile = piles[Math.floor(grain.x / G)];
    if (!pile || grain.vy < 0 || grain.y < surface(pile) - G) return true;
    pile.push(grain.color);
    return false;
  }

  function produce(): void {
    const shape = PROJECTS[made++ % PROJECTS.length] ?? [];
    const grains: Job['grains'] = [];
    shape.forEach((row, j) =>
      [...row].forEach((ink, i) => {
        const color = INK[ink];
        if (!color) return;
        const x = left + WIDTH - 10 - between(0, 20);
        const grain = held(x, beltY - 20 + between(-14, 14), color);
        grains.push({ grain, dx: i * G, dy: (j - shape.length) * G });
      }),
    );
    jobs.push({ x: left + WIDTH - 48, grains });
    stock -= grains.length;
    band.current?.deliver();
  }

  /** Moves a project along the belt; at the end it falls back into sand. */
  function carry(job: Job): boolean {
    job.x += 0.75;
    for (const { grain, dx, dy } of job.grains) {
      grain.homeX = job.x + dx;
      grain.homeY = beltY + dy;
      comeBack(grain, 0.09);
    }
    if (job.x < beltEnd - 16) return true;
    for (const { grain } of job.grains) {
      flying.push({
        x: grain.x,
        y: grain.y,
        vx: grain.vx + between(0.2, 1.8),
        vy: grain.vy - between(0, 1.5),
        color: grain.color,
        rising: false,
      });
    }
    return false;
  }

  function step(): void {
    tick++;
    for (const grain of factory) comeBack(grain, 0.035);
    dig();
    slide();
    if (tick % LIT === 0) band.current?.light((tick / LIT) % 4);
    if (!calm.matches) {
      if (tick % 3 === 0 && stock < 2 * PROJECT_GRAINS) swallow();
      const last = jobs.at(-1);
      if (stock >= PROJECT_GRAINS && (!last || last.x > left + WIDTH + 70)) produce();
      if (tick % LIT === 0) {
        const color = [BLUE, GREEN, GOLD, DIM][(tick / LIT) % 4];
        puffs.push({ x: left + 126, y: top - 68, alpha: 0.9, color });
      }
      jobs = jobs.filter(carry);
    }
    flying = flying.filter(fly);
    for (const puff of puffs) {
      const dx = puff.x - pointer.x;
      const dy = puff.y - pointer.y;
      const near = Math.hypot(dx, dy) < 70 ? 0.05 : 0;
      puff.x += Math.sin((puff.y + tick) / 40) * 0.4 + 0.15 + dx * near;
      puff.y += dy * near - 0.6;
      puff.alpha -= 0.006;
    }
    puffs = puffs.filter((puff) => puff.alpha > 0);
    pointer.vx *= 0.8;
    pointer.vy *= 0.8;
  }

  function dot(x: number, y: number, color: string): void {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, G - 0.6, G - 0.6);
  }

  function draw(): void {
    ctx.clearRect(0, 0, width, height);
    ctx.font = '22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const puff of puffs) {
      ctx.globalAlpha = puff.alpha;
      ctx.fillStyle = puff.color;
      ctx.fillText('♪', puff.x, puff.y);
    }
    ctx.globalAlpha = 1;
    for (const job of jobs) for (const { grain } of job.grains) dot(grain.x, grain.y, grain.color);
    // The windows light up in turn: each agent at work.
    const lit = 1 + (Math.floor(tick / LIT) % 4);
    for (const grain of factory) {
      ctx.globalAlpha = grain.pane && grain.pane !== lit && !calm.matches ? 0.72 : 1;
      dot(grain.x, grain.y, grain.color);
    }
    ctx.globalAlpha = 1;
    piles.forEach((pile, i) => pile.forEach((color, j) => dot(i * G, height - (j + 1) * G, color)));
    for (const grain of flying) dot(grain.x, grain.y, grain.color);
  }

  // Listened on the page: the canvas itself never takes a click from what is above it.
  const onMove = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    if (pointer.there) {
      pointer.vx = clamp((pointer.vx + x - pointer.x) / 2, -40, 40);
      pointer.vy = clamp((pointer.vy + y - pointer.y) / 2, -40, 40);
    }
    Object.assign(pointer, { x, y, there: true });
  };
  const onLeave = () => Object.assign(pointer, { x: -999, y: -999, there: false });

  let frame = 0;
  let last = performance.now();
  let due = 0;
  const loop = (now: number) => {
    // The same speed on every screen; a page left in the background does not catch up.
    due = Math.min(3 * FRAME, due + Math.max(0, now - last));
    last = now;
    for (; due >= FRAME; due -= FRAME) step();
    draw();
    frame = requestAnimationFrame(loop);
  };

  const resized = new ResizeObserver(() => {
    if (canvas.clientWidth !== width || canvas.clientHeight !== height) setup();
  });
  setup();
  resized.observe(canvas);
  window.addEventListener('pointermove', onMove);
  document.documentElement.addEventListener('pointerleave', onLeave);
  frame = requestAnimationFrame(loop);
  return () => {
    cancelAnimationFrame(frame);
    resized.disconnect();
    window.removeEventListener('pointermove', onMove);
    document.documentElement.removeEventListener('pointerleave', onLeave);
  };
}
