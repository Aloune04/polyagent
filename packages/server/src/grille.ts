import type { DifficultyModels, EngineId, ModelChoice, ModelPrices } from '@multi-ide/shared';
import { priceOf } from './couts.js';
import { TOP_MODEL } from './modeles-couteux.js';

/**
 * The default grid of models by difficulty (ADR-0069): the models of the person's main AI,
 * ranked in four levels (fast and cheap, balanced, strong, strongest) by their known price
 * (Réglages > Coûts), else by their family. A top model (like Fable) is never in it.
 */

/** Where the models of each tool come from in the catalog. */
const SOURCE: Partial<Record<EngineId, ModelChoice['source']>> = {
  claude: 'claude',
  codex: 'codex',
  opencode: 'opencode',
};

/** A model's weight without a known price: by the words of its family. */
function familyWeight(model: string): number {
  const name = model.toLowerCase();
  if (/nano|mini|haiku|flash|lite|small|tiny/.test(name)) return 0.5;
  if (/opus|\bpro\b|-pro|max|large|ultra/.test(name)) return 5;
  return 2;
}

/** The weight of a model: its price per million tokens, else its family's. */
export function modelWeight(model: string, prices: ModelPrices): number {
  return priceOf(model, prices) ?? familyWeight(model);
}

/**
 * Four levels out of a list of models: one model per distinct weight (the first listed), spread
 * from the cheapest to the dearest. `haiku, sonnet, opus` gives `haiku, sonnet, sonnet, opus`.
 * None without a model.
 */
export function gridOf(models: string[], prices: ModelPrices): DifficultyModels | undefined {
  const byWeight = new Map<number, string>();
  for (const model of models) {
    if (TOP_MODEL.test(model)) continue;
    const weight = modelWeight(model, prices);
    if (!byWeight.has(weight)) byWeight.set(weight, model);
  }
  const steps = [...byWeight].sort((a, b) => a[0] - b[0]).map(([, model]) => model);
  if (steps.length === 0) return undefined;
  const at = (level: number) => steps[Math.round(((level - 1) * (steps.length - 1)) / 3)];
  return { 1: at(1), 2: at(2), 3: at(3), 4: at(4) };
}

/** The default grid for the tool of the main AI, from the models it announces. */
export function defaultGrid(
  engine: EngineId,
  catalog: ModelChoice[],
  prices: ModelPrices,
): DifficultyModels | undefined {
  const source = SOURCE[engine];
  if (!source) return undefined;
  return gridOf(
    catalog.filter((m) => m.source === source).map((m) => m.value),
    prices,
  );
}
