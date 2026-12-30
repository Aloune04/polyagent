import { describe, expect, it } from 'vitest';
import {
  CAT_SPOTS,
  COFFEE,
  DESK,
  DOOR,
  furnish,
  OpenSpace,
  SOFA,
  way,
  type Goal,
  type Person,
  type Place,
} from '../../client/src/lib/openSpace.js';

/** Always the same « random » numbers. */
function dice(): () => number {
  let n = 7;
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
}
const team = (n: number, goal: Goal = 'roam'): Person[] => [
  { id: 'chef', leads: true, goal: 'desk' },
  ...Array.from({ length: n }, (_, i) => ({ id: `a${i}`, leads: false, goal })),
];

describe('the open space (ADR-0099)', () => {
  it('nobody walks through a desk, wherever they come from', () => {
    const room = furnish(team(16));
    const places: Place[] = [...room.seats.values(), ...COFFEE, ...SOFA, ...CAT_SPOTS];
    const crossed: string[] = [];
    for (const from of places) {
      for (const to of places) {
        if (from === to) continue;
        let at: { x: number; y: number } = from;
        for (const next of way(from, to)) {
          for (let k = 0; k <= 20; k++) {
            const x = at.x + ((next.x - at.x) * k) / 20;
            const y = at.y + ((next.y - at.y) * k) / 20;
            for (const d of room.desks) {
              const half = (d.large ? 52 : DESK.width) / 2;
              const inside =
                x > d.x - half && x < d.x + half && y > d.y + (d.large ? 8 : 0) && y < d.y + 14;
              if (inside) crossed.push(`${from.key} → ${to.key} : bureau de ${d.id}`);
            }
          }
          at = next;
        }
        expect(at).toBe(to);
      }
    }
    expect(crossed).toEqual([]);
  });

  it('at rest they move, drink coffee and talk by two; never two at the same place', () => {
    const space = new OpenSpace(dice());
    space.set(team(6));
    let cups = 0;
    let talks = 0;
    let walks = 0;
    let games = 0;
    for (let i = 0; i < 1200; i++) {
      space.step(0.1);
      const talking = space.actors.filter((a) => a.talking || a.playing).length;
      expect(talking % 2).toBe(0);
      talks += talking;
      cups += space.actors.filter((a) => a.cup).length;
      games += space.actors.filter((a) => a.playing).length;
      walks += space.actors.filter((a) => a.pose === 'walk').length;
      const resting = space.actors.filter((a) => a.pose !== 'walk').map((a) => `${a.x},${a.y}`);
      expect(new Set(resting).size).toBe(resting.length);
    }
    expect(Math.min(cups, talks, walks, games)).toBeGreaterThan(0);
  });

  it('goes to its desk as soon as its agent works, and stays there', () => {
    const space = new OpenSpace(dice());
    space.set(team(3));
    for (let i = 0; i < 300; i++) space.step(0.1);
    const room = space.set(team(3, 'desk'));
    for (let i = 0; i < 200; i++) space.step(0.1);
    for (const actor of space.actors) {
      const seat = room.seats.get(actor.id)!;
      expect(actor).toMatchObject({ x: seat.x, y: seat.y, pose: seat.pose, cup: false });
    }
  });

  it('with less motion asked, everyone is where they go at once', () => {
    const space = new OpenSpace(dice(), true);
    space.set(team(3));
    space.set(team(3, 'sleep'));
    expect(space.actors.filter((a) => a.pose === 'sofa')).toHaveLength(3);
  });

  it('a page higher than the room gets a meeting table, left when the page is lower again', () => {
    expect(furnish(team(6)).meeting).toBeUndefined();
    const high = furnish(team(6), 380);
    expect(high.height).toBe(380);
    expect(furnish(team(6), 5000).height).toBeLessThan(500);
    const space = new OpenSpace(dice());
    space.set(team(6), 380);
    const atTable = () => space.actors.filter((a) => a.y > 240);
    for (let i = 0; i < 3000 && !atTable().some((a) => a.talking); i++) space.step(0.1);
    expect(atTable().filter((a) => a.talking)).toHaveLength(2);
    const low = space.set(team(6));
    for (let i = 0; i < 300; i++) space.step(0.1);
    expect(space.actors.every((a) => a.y < low.height)).toBe(true);
  });

  it('the cat walks and sleeps by itself, and stays still with less motion asked', () => {
    const space = new OpenSpace(dice());
    space.set(team(3));
    let walks = 0;
    let naps = 0;
    for (let i = 0; i < 3000; i++) {
      space.step(0.1);
      if (space.cat.walks) walks++;
      if (space.cat.asleep) naps++;
    }
    expect(Math.min(walks, naps)).toBeGreaterThan(0);
    const still = new OpenSpace(dice(), true);
    still.set(team(3));
    const before = still.cat;
    for (let i = 0; i < 600; i++) still.step(0.1);
    expect(still.cat).toEqual(before);
  });

  it('another project: its people are already there; someone new comes in by the door', () => {
    const space = new OpenSpace(dice());
    space.set(team(2, 'desk'));
    const others: Person[] = ['b0', 'b1'].map((id) => ({ id, leads: false, goal: 'desk' }));
    const room = space.set(others);
    for (const actor of space.actors) {
      expect(actor).toMatchObject({ x: room.seats.get(actor.id)!.x, pose: 'sit' });
    }
    space.set([...others, { id: 'b2', leads: false, goal: 'desk' }]);
    expect(space.actors.find((a) => a.id === 'b2')).toMatchObject({ x: DOOR.x, pose: 'walk' });
  });

  it('someone at rest does pull-ups; whoever looks after the skills comes and counts', () => {
    const space = new OpenSpace(dice());
    space.set([...team(5), { id: 'coach', leads: false, coach: true, goal: 'roam' }]);
    let counted = 0;
    for (let i = 0; i < 6000; i++) {
      space.step(0.1);
      const coaching = space.actors.filter((a) => a.coaching);
      if (coaching.length === 0) continue;
      counted++;
      expect(coaching.map((a) => a.id)).toEqual(['coach']);
      expect(space.actors.some((a) => a.id === 'coach' && a.pose === 'bar')).toBe(false);
    }
    expect(counted).toBeGreaterThan(0);
  });
});
