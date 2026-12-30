import { memo } from 'react';
import type { Direction, Look } from '../lib/openSpace';

// Everything in the office is drawn here, square by square: no image, no library (ADR-0099).

export type Block = [x: number, y: number, width: number, height: number, color: string];

export const Blocks = ({ of }: { of: Block[] }) =>
  of.map(([x, y, width, height, fill], i) => (
    <rect key={i} x={x} y={y} width={width} height={height} fill={fill} />
  ));

const SKIN = ['#f2c9a1', '#d9a273', '#a86f47', '#74482e', '#f7dcc4'];
const HAIR = ['#2c2320', '#6b4226', '#c98b3a', '#8d2f23', '#7b8294', '#5a3d78'];
const DARK = '#171a22';
const PAPER = '#f4f1e8';
const SHADE = 'rgb(0 0 0 / 0.14)';

export type Clothes = 'directeur' | 'chef' | 'equipe' | 'agent';

const CUTS = ['short', 'long', 'bun', 'curly', 'crest'] as const;
type Cut = (typeof CUTS)[number];
interface Face {
  skin: string;
  hair: string;
  cut: Cut;
  beard: boolean;
  glasses: boolean;
}

/** The same person always has the same face. */
function faceOf(id: string): Face {
  let n = 7;
  for (const c of id) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return {
    skin: SKIN[n % SKIN.length],
    hair: HAIR[(n >>> 4) % HAIR.length],
    cut: CUTS[(n >>> 9) % CUTS.length],
    beard: (n >>> 13) % 5 === 0,
    glasses: (n >>> 17) % 3 === 0,
  };
}

/** The hair of each cut, over the head that is 8 squares wide from [4, 2]. */
function hairOf(cut: Cut, view: 'front' | 'back' | 'side', c: string): Block[] {
  const more: Partial<Record<Cut, Block[]>> = {
    bun: view === 'side' ? [[2, 0, 4, 3, c]] : [[6, -1, 4, 2, c]],
    curly: [
      [3, 0, 3, 3, c],
      [7, 0, 3, 2, c],
      [10, 0, 3, 3, c],
    ],
    crest: [[6, -1, 5, 2, c]],
  };
  const long = cut === 'long';
  const thick = long || cut === 'curly';
  const base: Record<typeof view, Block[]> = {
    back: [
      [4, 1, 8, long ? 9 : 6, c],
      [3, 2, 10, long ? 8 : 3, c],
    ],
    side: [
      [4, 1, 8, 2, c],
      [4, 2, 3, long ? 8 : 4, c],
    ],
    front: [
      [4, 1, 8, 2, c],
      [4, 3, 3, 1, c],
      [3, 2, 1, long ? 8 : thick ? 5 : 3, c],
      [12, 2, 1, long ? 8 : thick ? 5 : 3, c],
    ],
  };
  return [...base[view], ...(more[cut] ?? []), [6, 1, 3, 1, 'rgb(255 255 255 / 0.22)']];
}

interface PersonProps extends Look {
  id: string;
  clothes: Clothes;
  /** The color of the team: the clothes, or the tie of the one who leads. */
  color: string;
  handUp: boolean;
  typing: boolean;
  asleep: boolean;
  folder: boolean;
}

/** Someone, 16 squares wide and 24 high, the feet at the bottom. */
export const PersonSprite = memo(function PersonSprite(p: PersonProps) {
  const { skin, hair, cut, beard, glasses } = faceOf(p.id);
  const suit = p.clothes === 'directeur' || p.clothes === 'chef';
  const jacket = p.clothes === 'directeur' ? '#20273d' : p.clothes === 'chef' ? '#4a5268' : p.color;
  const trousers = suit ? jacket : '#39415a';
  const tie = p.clothes === 'directeur' ? '#d8343f' : p.clothes === 'chef' ? '#4f7cff' : '#ffffff';
  const side = p.dir === 'left' || p.dir === 'right';
  const back = p.dir === 'back';
  const seated = p.pose === 'sit' || p.pose === 'sofa';
  const hairs = hairOf(cut, back ? 'back' : side ? 'side' : 'front', hair);
  const beards: Block[] =
    !beard || back
      ? []
      : side
        ? [[7, 7, 5, 2, hair]]
        : [
            [4, 7, 8, 2, hair],
            [7, 7, 2, 1, skin],
          ];
  const lenses: Block[] =
    !glasses || back
      ? []
      : side
        ? [
            [9, 4, 3, 1, DARK],
            [9, 7, 3, 1, DARK],
            [6, 5, 3, 1, DARK],
          ]
        : [
            [5, 4, 3, 1, DARK],
            [8, 4, 3, 1, DARK],
            [5, 7, 3, 1, DARK],
            [8, 7, 3, 1, DARK],
          ];
  const eyes: Block[] = back
    ? []
    : p.asleep
      ? [
          [5, 6, 2, 1, DARK],
          [9, 6, 2, 1, DARK],
        ]
      : side
        ? [[10, 5, 1, 2, DARK]]
        : [
            [6, 5, 1, 2, DARK],
            [9, 5, 1, 2, DARK],
          ];
  const front: Block[] =
    back || side || p.clothes === 'agent'
      ? []
      : suit
        ? [
            [6, 9, 4, 2, PAPER],
            [7, 11, 2, 2, PAPER],
            [7, 9, 2, 5, tie],
            [5, 9, 1, 3, '#0f1422'],
            [10, 9, 1, 3, '#0f1422'],
          ]
        : [[7, 9, 2, 5, tie]];
  const leg = (x: number): Block[] => [
    [x, 17, 3, 5, trousers],
    [x, 22, 3, 2, DARK],
  ];
  return (
    <svg
      className="person-sprite"
      viewBox="0 0 16 24"
      shapeRendering="crispEdges"
      aria-hidden
      style={p.dir === 'left' ? { transform: 'scaleX(-1)' } : undefined}
    >
      {/* Hands on the bar, the body goes up and down. */}
      {p.pose === 'bar' && (
        <Blocks
          of={[
            [2, -3, 2, 14, jacket],
            [12, -3, 2, 14, jacket],
            [2, -5, 2, 2, skin],
            [12, -5, 2, 2, skin],
          ]}
        />
      )}
      <g className={p.pose === 'bar' ? 'person-pull' : undefined}>
        {!seated && (
          <>
            <g className="person-leg">
              <Blocks of={leg(side ? 6 : 5)} />
            </g>
            <g className="person-leg person-leg-2">
              <Blocks of={leg(8)} />
            </g>
          </>
        )}
        {seated && !back && (
          <Blocks
            of={[
              [4, 16, 8, 3, trousers],
              [4, 19, 3, 3, trousers],
              [9, 19, 3, 3, trousers],
              [4, 22, 3, 1, DARK],
              [9, 22, 3, 1, DARK],
            ]}
          />
        )}
        <g className={p.asleep ? 'person-asleep' : undefined}>
          <Blocks of={side ? [[5, 9, 6, 8, jacket]] : [[4, 9, 8, 8, jacket]]} />
          <Blocks of={front} />
          <Blocks
            of={[
              // Light comes from the left: the other side of the clothes and of the face is darker.
              [side ? 9 : 10, 9, 2, 8, SHADE],
              [4, 2, 8, 7, skin],
              [11, 3, 1, 6, SHADE],
              ...beards,
              ...(!back && !side && !p.asleep ? ([[7, 8, 2, 1, '#b5605a']] as Block[]) : []),
              ...hairs,
            ]}
          />
          <g className={p.asleep ? undefined : 'person-eyes'}>
            <Blocks of={eyes} />
          </g>
          <Blocks of={p.asleep ? [] : lenses} />
        </g>
      </g>
      {/* The arms, for what is being done. */}
      {p.pose !== 'bar' && (
        <g className={p.typing ? 'person-typing' : undefined}>
          <Blocks
            of={
              side
                ? [
                    [7, 10, 2, 5, jacket],
                    [8, 15, 2, 1, skin],
                  ]
                : [
                    [2, 10, 2, 5, jacket],
                    [2, 15, 2, 1, skin],
                  ]
            }
          />
        </g>
      )}
      {!side && !p.handUp && p.pose !== 'bar' && (
        <g className={p.typing ? 'person-typing person-typing-2' : undefined}>
          <Blocks
            of={[
              [12, 10, 2, 5, jacket],
              [12, 15, 2, 1, skin],
            ]}
          />
        </g>
      )}
      {p.handUp && (
        <g className="person-hand-up">
          <Blocks
            of={[
              [12, 3, 2, 8, jacket],
              [12, 1, 2, 2, skin],
            ]}
          />
        </g>
      )}
      {p.cup && !seated && !p.playing && p.pose !== 'bar' && (
        <Blocks
          of={
            back
              ? [[13, 12, 2, 3, PAPER]]
              : side
                ? [
                    [10, 12, 3, 3, PAPER],
                    [10, 12, 3, 1, '#6b4226'],
                  ]
                : [
                    [12, 12, 3, 3, PAPER],
                    [12, 12, 3, 1, '#6b4226'],
                  ]
          }
        />
      )}
      {p.cup && !seated && !p.playing && !back && p.pose !== 'bar' && (
        <g className="person-steam">
          <Blocks
            of={[
              [side ? 11 : 13, 9, 1, 2, 'rgb(255 255 255 / 0.75)'],
              [side ? 12 : 14, 7, 1, 2, 'rgb(255 255 255 / 0.5)'],
            ]}
          />
        </g>
      )}
      {p.playing && (
        <Blocks
          of={[
            [10, 14, 3, 1, '#6b4326'],
            [12, 11, 3, 4, '#d8343f'],
          ]}
        />
      )}
      {p.folder && <Blocks of={[[back ? 12 : 10, 11, 4, 5, '#3fb68b']]} />}
      {/* The chair, seen from behind. */}
      {p.pose === 'sit' && (
        <Blocks
          of={[
            [4, 13, 8, 6, '#2b3040'],
            [7, 19, 2, 3, '#1d212d'],
            [4, 22, 8, 1, '#1d212d'],
          ]}
        />
      )}
    </svg>
  );
});

export type Screen = 'code' | 'green' | 'red' | 'off';
const SCREENS: Record<Screen, string> = {
  code: '#10182c',
  green: '#1f7a4d',
  red: '#a32a37',
  off: '#1a1e29',
};
const LINES: Block[] = [0, 6].flatMap((y): Block[] => [
  [10, y, 6, 1, '#6c8cff'],
  [12, y + 2, 7, 1, '#3fb68b'],
  [12, y + 4, 5, 1, '#e0a43a'],
]);

/** A desk of the open space, its screen towards us: 34 squares wide. */
export const DeskSprite = memo(function DeskSprite({ id, screen }: { id: string; screen: Screen }) {
  const clip = `ecran-${id}`;
  return (
    <svg viewBox="0 0 34 28" shapeRendering="crispEdges" aria-hidden>
      <Blocks
        of={[
          [0, 12, 34, 9, '#d8b07a'],
          [0, 21, 34, 3, '#a97d4b'],
          [1, 24, 2, 4, '#7c5a34'],
          [31, 24, 2, 4, '#7c5a34'],
          [7, 0, 20, 12, '#3a4154'],
          [8, 1, 18, 10, SCREENS[screen]],
          [15, 12, 4, 2, '#3a4154'],
          [2, 14, 4, 5, PAPER],
          [28, 13, 3, 4, ['#cf6bdd', '#6c8cff', '#3fb68b', '#ef7f5a'][id.length % 4]],
          [11, 16, 12, 3, '#59617a'],
        ]}
      />
      <clipPath id={clip}>
        <rect x={8} y={1} width={18} height={10} />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        {screen === 'code' && (
          <g className="desk-code">
            <Blocks of={LINES.map(([x, y, w, h, c]) => [x, y + 2, w, h, c] as Block)} />
          </g>
        )}
        {screen === 'green' && (
          <Blocks
            of={[
              [13, 6, 2, 2, '#d3ffe4'],
              [15, 8, 2, 2, '#d3ffe4'],
              [17, 6, 2, 2, '#d3ffe4'],
              [19, 4, 2, 2, '#d3ffe4'],
            ]}
          />
        )}
        {screen === 'red' && (
          <Blocks
            of={[
              [16, 3, 2, 4, '#ffe0dd'],
              [16, 8, 2, 2, '#ffe0dd'],
            ]}
          />
        )}
      </g>
    </svg>
  );
});

/** The large desk of the one who leads, who faces the room. */
export const LargeDeskSprite = memo(function LargeDeskSprite() {
  return (
    <svg viewBox="0 0 52 24" shapeRendering="crispEdges" aria-hidden>
      <Blocks
        of={[
          [0, 6, 52, 6, '#8a5a34'],
          [1, 12, 50, 10, '#6b4326'],
          [4, 14, 20, 6, '#7a4e2d'],
          [28, 14, 20, 6, '#7a4e2d'],
          [2, 22, 4, 2, '#4d2f1a'],
          [46, 22, 4, 2, '#4d2f1a'],
          [4, 0, 11, 8, '#3a4154'],
          [8, 8, 3, 1, '#3a4154'],
          [38, 5, 8, 3, PAPER],
          [39, 4, 8, 1, '#d9d3c2'],
          [33, 3, 1, 4, '#d8343f'],
          [21, 15, 10, 3, '#e0a43a'],
        ]}
      />
    </svg>
  );
});

export const PlantSprite = memo(function PlantSprite() {
  return (
    <svg viewBox="0 0 16 26" shapeRendering="crispEdges" aria-hidden>
      <Blocks
        of={[
          [7, 4, 2, 13, '#2f8f5f'],
          [3, 2, 3, 7, '#3fb68b'],
          [5, 7, 3, 3, '#2f8f5f'],
          [10, 0, 3, 8, '#3fb68b'],
          [9, 7, 3, 3, '#2f8f5f'],
          [0, 7, 3, 4, '#3fb68b'],
          [2, 10, 5, 2, '#2f8f5f'],
          [13, 8, 3, 4, '#3fb68b'],
          [9, 11, 5, 2, '#2f8f5f'],
          [3, 16, 10, 2, '#e6e0d2'],
          [4, 18, 8, 8, '#c9c1ae'],
        ]}
      />
    </svg>
  );
});

export const SofaSprite = memo(function SofaSprite() {
  return (
    <svg viewBox="0 0 72 26" shapeRendering="crispEdges" aria-hidden>
      <Blocks
        of={[
          [4, 0, 64, 12, '#4c6fb8'],
          [4, 12, 64, 8, '#5f84d1'],
          [0, 5, 6, 17, '#3f5d9c'],
          [66, 5, 6, 17, '#3f5d9c'],
          [25, 12, 1, 8, '#4c6fb8'],
          [46, 12, 1, 8, '#4c6fb8'],
          [4, 20, 64, 3, '#3f5d9c'],
          [3, 23, 3, 3, '#6b4326'],
          [66, 23, 3, 3, '#6b4326'],
        ]}
      />
    </svg>
  );
});

export const LowTableSprite = memo(function LowTableSprite() {
  return (
    <svg viewBox="0 0 34 14" shapeRendering="crispEdges" aria-hidden>
      <Blocks
        of={[
          [0, 2, 34, 7, '#d8b07a'],
          [0, 9, 34, 2, '#a97d4b'],
          [2, 11, 2, 3, '#7c5a34'],
          [30, 11, 2, 3, '#7c5a34'],
          [6, 3, 7, 4, '#ef7f5a'],
          [20, 1, 3, 4, PAPER],
        ]}
      />
    </svg>
  );
});

/** The table tennis; its ball only flies between two players. */
export const TableTennisSprite = memo(function TableTennisSprite({ played }: { played: boolean }) {
  return (
    <svg viewBox="0 0 64 34" shapeRendering="crispEdges" aria-hidden>
      <Blocks
        of={[
          [0, 10, 64, 14, '#2f7d5b'],
          [0, 10, 64, 1, PAPER],
          [0, 16, 64, 1, '#8fc4aa'],
          [0, 23, 64, 2, '#1f5a40'],
          [4, 25, 2, 9, '#3a4154'],
          [58, 25, 2, 9, '#3a4154'],
          [31, 6, 2, 18, '#e9edf2'],
        ]}
      />
      {played ? (
        <rect className="office-ball" x={5} y={8} width={2} height={2} fill="#ff9d3c" />
      ) : (
        <rect x={12} y={14} width={2} height={2} fill="#ff9d3c" />
      )}
    </svg>
  );
});

export const BarSprite = memo(function BarSprite() {
  return (
    <svg viewBox="0 0 38 48" shapeRendering="crispEdges" aria-hidden>
      <Blocks
        of={[
          [2, 2, 2, 44, '#59617a'],
          [34, 2, 2, 44, '#59617a'],
          [1, 2, 36, 2, '#3a4154'],
          [0, 46, 7, 2, '#3a4154'],
          [31, 46, 7, 2, '#3a4154'],
        ]}
      />
    </svg>
  );
});

export const MeetingSprite = memo(function MeetingSprite() {
  return (
    <svg viewBox="0 0 60 28" shapeRendering="crispEdges" aria-hidden>
      <Blocks
        of={[
          [3, 4, 54, 14, '#e9e4d8'],
          [0, 7, 60, 8, '#e9e4d8'],
          [0, 15, 60, 3, '#b9b19f'],
          [27, 18, 6, 8, '#3a4154'],
          [20, 25, 20, 3, '#3a4154'],
          [23, 2, 14, 8, '#3a4154'],
          [24, 3, 12, 6, '#6c8cff'],
          [21, 10, 18, 2, '#59617a'],
          [8, 9, 7, 4, '#ffffff'],
          [46, 7, 4, 5, '#ef7f5a'],
        ]}
      />
    </svg>
  );
});

/** The cat: 16 squares wide, towards the right. */
export const CatSprite = memo(function CatSprite({
  dir,
  walks,
  asleep,
}: {
  dir: Direction;
  walks: boolean;
  asleep: boolean;
}) {
  const [fur, stripe] = ['#e08a3c', '#b9662a'];
  return (
    <svg
      viewBox="0 0 16 11"
      shapeRendering="crispEdges"
      aria-hidden
      style={dir === 'left' ? { transform: 'scaleX(-1)' } : undefined}
    >
      {asleep ? (
        <Blocks
          of={[
            [3, 5, 10, 5, fur],
            [2, 7, 12, 4, fur],
            [5, 5, 1, 3, stripe],
            [8, 5, 1, 3, stripe],
            [10, 5, 1, 1, stripe],
            [13, 5, 1, 1, stripe],
            [11, 8, 2, 1, DARK],
            [3, 10, 8, 1, stripe],
          ]}
        />
      ) : (
        <>
          <Blocks
            of={[
              [1, 1, 1, 5, stripe],
              [2, 5, 2, 1, stripe],
              [3, 5, 8, 4, fur],
              [5, 5, 1, 2, stripe],
              [8, 5, 1, 2, stripe],
              [10, 2, 5, 5, fur],
              [10, 1, 1, 1, stripe],
              [14, 1, 1, 1, stripe],
              [13, 4, 1, 1, DARK],
              [11, 7, 3, 1, PAPER],
            ]}
          />
          <g className={walks ? 'cat-leg' : undefined}>
            <Blocks
              of={[
                [3, 9, 1, 2, fur],
                [9, 9, 1, 2, fur],
              ]}
            />
          </g>
          <g className={walks ? 'cat-leg cat-leg-2' : undefined}>
            <Blocks
              of={[
                [5, 9, 1, 2, stripe],
                [11, 9, 1, 2, stripe],
              ]}
            />
          </g>
        </>
      )}
    </svg>
  );
});

const NOTES = ['#6c8cff', '#ffc940', '#e5525c', '#3fb68b'];

/** The board: a note for each agent, under at work, waiting, in error or ready (`counts`). */
export const BoardSprite = memo(function BoardSprite({ counts }: { counts: string }) {
  const columns = counts.split(',').map(Number);
  return (
    <svg viewBox="0 0 54 28" shapeRendering="crispEdges" aria-hidden>
      <Blocks
        of={[
          [0, 0, 54, 28, '#8b93a5'],
          [1, 1, 52, 26, '#ffffff'],
          ...columns.flatMap((count, i): Block[] => [
            [3 + i * 12.5, 3, 10, 2, NOTES[i]],
            // Two by two, eight at most: beyond, the column is full.
            ...Array.from({ length: Math.min(count, 8) }, (_, n): Block => [
              3 + i * 12.5 + (n % 2) * 5.5,
              7 + Math.floor(n / 2) * 5,
              4.5,
              4,
              NOTES[i],
            ]),
          ]),
        ]}
      />
    </svg>
  );
});

/** The clock on the wall, at the hour of the computer. */
export const ClockSprite = memo(function ClockSprite({ minutes }: { minutes: number }) {
  return (
    <svg viewBox="0 0 14 14" aria-hidden>
      <circle cx={7} cy={7} r={6.5} fill="#3a4154" />
      <circle cx={7} cy={7} r={5.3} fill="#ffffff" />
      <g stroke={DARK} strokeLinecap="round">
        <path d="M7 7V4.4" strokeWidth={1.1} transform={`rotate(${minutes / 2} 7 7)`} />
        <path d="M7 7V2.8" strokeWidth={0.7} transform={`rotate(${(minutes % 60) * 6} 7 7)`} />
      </g>
    </svg>
  );
});

/** The walls, the floor and what stands against the walls. */
export const RoomSprite = memo(function RoomSprite({
  width,
  height,
  night,
  rug,
}: {
  width: number;
  height: number;
  night: boolean;
  /** Where the rug of the meeting table is, if there is one. */
  rug?: number;
}) {
  const planks: Block[] = [];
  for (let y = 48; y < height; y += 8) {
    planks.push([0, y + 7, width, 1, '#b68d5e']);
    for (let x = ((y / 8) % 3) * 22; x < width; x += 66) {
      if ((x + y) % 5 === 0) planks.push([x, y, 66, 7, '#c0966a']);
      planks.push([x, y, 1, 7, '#b68d5e']);
    }
  }
  const sky = night ? '#1b2547' : '#9fd4f2';
  const windows = [152, 222, 292].flatMap((x): Block[] => [
    [x - 2, 6, 52, 32, '#f4f1e8'],
    [x, 8, 48, 28, sky],
    ...(night
      ? ([
          [x + 8, 12, 1, 1, '#ffffff'],
          [x + 30, 15, 1, 1, '#ffffff'],
          [x + 40, 10, 1, 1, '#ffffff'],
          [x + 4, 26, 9, 10, '#0f1630'],
          [x + 15, 21, 10, 15, '#0f1630'],
          [x + 28, 28, 14, 8, '#0f1630'],
          [x + 17, 24, 2, 2, '#ffd977'],
          [x + 31, 31, 2, 2, '#ffd977'],
        ] as Block[])
      : ([
          [x + 6, 13, 12, 3, '#ffffff'],
          [x + 9, 11, 6, 2, '#ffffff'],
          [x + 30, 17, 10, 3, '#ffffff'],
          [x + 4, 28, 9, 8, '#7fb0c9'],
          [x + 15, 23, 10, 13, '#6ea1bb'],
          [x + 28, 29, 14, 7, '#7fb0c9'],
        ] as Block[])),
    [x + 23, 8, 2, 28, '#f4f1e8'],
    [x - 3, 38, 54, 2, '#d9d3c2'],
  ]);
  return (
    <svg
      className="office-room"
      viewBox={`0 0 ${width} ${height}`}
      shapeRendering="crispEdges"
      aria-hidden
    >
      <Blocks
        of={[
          [0, 0, width, 48, '#dfe4ea'],
          [0, 0, width, 3, '#c6cedb'],
          [0, 44, width, 4, '#8b93a5'],
          [0, 48, width, height - 48, '#c79e70'],
          ...planks,
          [0, 48, width, 3, 'rgb(0 0 0 / 0.12)'],
          ...windows,
          // The door.
          [2, 8, 18, 40, '#8a5a34'],
          [4, 10, 14, 38, '#a06a3e'],
          [15, 28, 2, 2, '#e0a43a'],
          // The logo.
          [106, 10, 9, 8, '#6c8cff'],
          [117, 10, 9, 8, '#3fb68b'],
          [106, 20, 9, 8, '#e0a43a'],
          [117, 20, 9, 8, '#4a5fb0'],
          // The rugs: the one who leads, then the sofa.
          [22, 54, 90, 44, '#7b3442'],
          [24, 56, 86, 40, '#8f3f4f'],
          [352, 134, 88, 64, '#2f6f73'],
          [354, 136, 84, 60, '#3a8286'],
          ...(rug === undefined
            ? []
            : ([
                [122, rug - 36, 136, 58, '#3d4a80'],
                [124, rug - 34, 132, 54, '#4c5b9a'],
                [128, rug - 30, 124, 1, '#6c8cff'],
                [128, rug + 15, 124, 1, '#6c8cff'],
              ] as Block[])),
          // The coffee corner.
          [350, 34, 78, 18, '#eef1f5'],
          [350, 32, 78, 4, '#6b4326'],
          [350, 50, 78, 3, '#b9c0cc'],
          [369, 38, 1, 12, '#b9c0cc'],
          [389, 38, 1, 12, '#b9c0cc'],
          [409, 38, 1, 12, '#b9c0cc'],
          [356, 14, 16, 18, '#3a4154'],
          [358, 16, 12, 4, '#d8343f'],
          [361, 23, 6, 7, '#171a22'],
          [363, 27, 3, 3, PAPER],
          [380, 27, 3, 5, PAPER],
          [385, 27, 3, 5, PAPER],
          [390, 27, 3, 5, '#ef7f5a'],
          [400, 24, 12, 8, '#e0a43a'],
          [402, 22, 3, 3, '#d8343f'],
          [407, 22, 3, 3, '#3fb68b'],
          [434, 8, 22, 46, '#cfd6df'],
          [434, 24, 22, 1, '#8b93a5'],
          [437, 14, 1, 7, '#8b93a5'],
          [437, 28, 1, 9, '#8b93a5'],
        ]}
      />
      {/* The sun of the windows on the floor. */}
      {!night &&
        [152, 222, 292].map((x) => (
          <path
            key={x}
            d={`M${x - 6} 56h48l-22 48h-48z`}
            fill="#fff3c4"
            opacity={0.2}
            shapeRendering="auto"
          />
        ))}
    </svg>
  );
});
