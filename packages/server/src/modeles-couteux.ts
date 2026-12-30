import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { DifficultyModels, ModelPermission, ModelPrices } from '@multi-ide/shared';
import { priceOf } from './couts.js';

/**
 * Costly models chosen by a chef (ADR-0069): the person is told of a model stronger than the
 * grid, and asked before a top model (like Fable) or any choice past the day's budget.
 */

/** Where a chosen model stands against the grid of its difficulty. */
export type CostTier = 'grille' | 'fort' | 'pointe';

/** Names of top models, above every level of the grid, whatever their price says. */
export const TOP_MODEL = /fable/i;

/**
 * `pointe`: dearer than the strongest model of the grid (level 4), or a known top model;
 * `fort`: dearer than the grid's model for this difficulty; else `grille`. A model without a
 * known price is judged by its name only.
 */
export function costTier(
  model: string | undefined,
  difficulty: 1 | 2 | 3 | 4 | undefined,
  grid: DifficultyModels,
  prices: ModelPrices,
): CostTier {
  if (!model) return 'grille';
  if (TOP_MODEL.test(model) && !Object.values(grid).some((m) => TOP_MODEL.test(m))) {
    return 'pointe';
  }
  const price = priceOf(model, prices);
  if (price === undefined) return 'grille';
  const top = priceOf(grid[4], prices);
  if (top !== undefined && price > top) return 'pointe';
  const own = difficulty ? priceOf(grid[difficulty], prices) : undefined;
  if (own !== undefined && price > own) return 'fort';
  return 'grille';
}

/**
 * Whether a model is at the grid's strongest level (4) or above: by price when both are known,
 * else by name.
 */
export function atTopLevel(model: string, grid: DifficultyModels, prices: ModelPrices): boolean {
  const price = priceOf(model, prices);
  const top = priceOf(grid[4], prices);
  if (price !== undefined && top !== undefined) return price >= top;
  return model === grid[4] || model.includes(grid[4]);
}

/** The top model one may ask for after the strongest of the grid, if the prices know one. */
export function topModel(grid: DifficultyModels, prices: ModelPrices): string | undefined {
  const top = priceOf(grid[4], prices) ?? 0;
  const dearer = Object.entries(prices)
    .filter(([name, price]) => price > top && !/-\d+$/.test(name))
    .sort((a, b) => a[1] - b[1]);
  return dearer[0]?.[0];
}

/** The requests for a costly model, kept until the person answers (`permissions-modeles.json`). */
export class ModelPermissions {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly file: string) {}

  static fileIn(dataDir: string): string {
    return path.join(dataDir, 'permissions-modeles.json');
  }

  async list(): Promise<ModelPermission[]> {
    try {
      return JSON.parse(await fs.readFile(this.file, 'utf8')) as ModelPermission[];
    } catch {
      return [];
    }
  }

  /** A new request; one per agent and model, the newest kept. */
  ask(request: Omit<ModelPermission, 'id' | 'at'>): Promise<ModelPermission> {
    return this.change(async (all) => {
      const kept = all.filter(
        (p) =>
          !(
            p.project === request.project &&
            p.agent === request.agent &&
            p.model === request.model
          ),
      );
      const asked: ModelPermission = { ...request, id: randomUUID().slice(0, 8), at: Date.now() };
      return [[...kept, asked], asked];
    });
  }

  /** Takes a request out of the list, answered (or its agent gone). */
  take(id: string): Promise<ModelPermission | undefined> {
    return this.change(async (all) => {
      const found = all.find((p) => p.id === id);
      return [all.filter((p) => p.id !== id), found];
    });
  }

  private change<T>(run: (all: ModelPermission[]) => Promise<[ModelPermission[], T]>): Promise<T> {
    const next = this.queue.then(async () => {
      const [all, result] = await run(await this.list());
      await fs.mkdir(path.dirname(this.file), { recursive: true });
      await fs.writeFile(this.file, `${JSON.stringify(all, null, 2)}\n`);
      return result;
    });
    this.queue = next.catch(() => undefined);
    return next;
  }
}
