import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { AgentCosts, CostsResponse, ProjectCosts } from '@multi-ide/shared';
import { ModelSelect } from './ModelSelect';
import { api } from '../lib/api';
import { locale, t } from '../lib/i18n';

/** Millions with one decimal: 1 234 567 → « 1,2 M ». */
export function millions(n: number): string {
  return `${(n / 1_000_000).toLocaleString(locale, { maximumFractionDigits: 1 })} M`;
}

/** Dollars: 1.234 → « 1,23 $ ». */
export function dollars(n: number): string {
  return t('{n} $', {
    n: n.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  });
}

const LEVEL_NAMES = [
  t('Sans difficulté'),
  t('Niveau 1'),
  t('Niveau 2'),
  t('Niveau 3'),
  t('Niveau 4'),
];

/** Thousands: 152 340 → « 152 k ». */
export function thousands(n: number): string {
  return `${Math.round(n / 1000).toLocaleString(locale)} k`;
}

/** A context past this is worth emptying once the agent has finished its task. */
const LONG_CONTEXT = 150_000;

/**
 * The tokens of every agent (ADR-0026): today, in all, the size of its context now, with the
 * daily budget, the models changed in batch and the contexts emptied between two tasks.
 */
export function CostsSettings() {
  const [costs, setCosts] = useState<CostsResponse>();
  const [error, setError] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [busy, setBusy] = useState(false);
  // Undefined until typed in: the saved budget then shows, and a reload never undoes a cleared field.
  const [typed, setTyped] = useState<string>();
  const budget = typed ?? (costs?.budget ? String(costs.budget) : '');
  const [model, setModel] = useState('sonnet');
  const [scope, setScope] = useState('');

  const load = useCallback(() => {
    api.costs().then(
      (c) => {
        setCosts(c);
      },
      (err: Error) => setError(err.message),
    );
  }, []);
  useEffect(() => {
    load();
    const timer = setInterval(load, 15_000);
    return () => clearInterval(timer);
  }, [load]);

  const run = async (action: () => Promise<string | undefined>) => {
    setBusy(true);
    setError(undefined);
    setMessage(undefined);
    try {
      setMessage(await action());
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const saveBudget = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const saved = await api.setBudget(budget.trim() ? Number(budget.replace(',', '.')) : 0);
      setCosts(saved);
      setTyped(undefined);
      return saved.budget ? t('Budget du jour : {n} M', { n: saved.budget }) : t('Plus de budget');
    });
  };

  const changeModels = (e: FormEvent) => {
    e.preventDefault();
    const [kind, value] = scope.split(':');
    void run(async () => {
      const changes = await api.setModels({
        model: model.trim(),
        ...(kind === 'projet' ? { project: value } : {}),
        ...(kind === 'equipe' ? { team: value } : {}),
        ...(kind === 'role' ? { role: value } : {}),
      });
      const later = changes.filter((c) => !c.live).length;
      const values = { n: changes.length, model: model.trim(), later };
      return later
        ? t('{n} agent(s) sur {model}, dont {later} au prochain lancement', values)
        : t('{n} agent(s) sur {model}', values);
    });
  };

  if (!costs) {
    return error ? (
      <p className="form-error">{error}</p>
    ) : (
      <p className="hint">{t('Chargement…')}</p>
    );
  }
  const all = costs.projects.flatMap((p) => p.agents);
  const teams = [...new Set(all.map((a) => a.team).filter(Boolean))] as string[];
  const roles = [...new Set(all.map((a) => a.role).filter(Boolean))] as string[];
  const used = costs.today.weighted / 1_000_000;
  const share = costs.budget ? Math.min(100, Math.round((used / costs.budget) * 100)) : undefined;

  return (
    <div className="settings-section costs" data-testid="costs-settings">
      <p className="hint">
        {t(
          'Les jetons de chaque agent Claude Code, lus dans ses conversations. Ils sont pondérés comme ils sont facturés : une relecture du cache compte 0,1, une écriture dans le cache 1,25, un jeton écrit 5. Le contexte est ce que l’IA relit à chaque réponse : le vider entre deux tâches coûte le moins.',
        )}
      </p>
      <div className="costs-today" data-testid="costs-today">
        <strong>{t('Aujourd’hui : {n}', { n: millions(costs.today.weighted) })}</strong>
        {costs.budget ? (
          <span>
            {' '}
            {t('sur {budget} M ({share} %)', { budget: costs.budget, share: share! })}
            <span
              className={`costs-bar ${share! >= 100 ? 'over' : share! >= 80 ? 'near' : ''}`}
              aria-hidden="true"
            >
              <span style={{ width: `${share}%` }} />
            </span>
          </span>
        ) : (
          <span className="hint"> {t('sans budget')}</span>
        )}
      </div>
      <form className="costs-form" onSubmit={saveBudget}>
        <label>
          {t('Budget du jour (millions de jetons pondérés)')}
          <input
            inputMode="decimal"
            value={budget}
            placeholder={t('aucun')}
            onChange={(e) => setTyped(e.target.value)}
          />
        </label>
        <button type="submit" className="button-secondary" disabled={busy}>
          {t('Enregistrer')}
        </button>
      </form>
      <p className="hint">
        {t(
          'À 80 % puis à 100 %, le directeur financier de l’onglet Direction est prévenu (sinon le directeur).',
        )}
      </p>
      <form className="costs-form" onSubmit={changeModels}>
        <label>
          {t('Modèle')}
          <ModelSelect value={model} onChange={setModel} empty={null} testId="costs-model" />
        </label>
        <label>
          {t('Pour')}
          <select value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="">{t('tous les agents des projets')}</option>
            {costs.projects
              .filter((p) => !p.direction)
              .map((p) => (
                // i18n-ignore : value read by changeModels
                <option key={p.id} value={`projet:${p.id}`}>
                  {t('projet {name}', { name: p.name })}
                </option>
              ))}
            {teams.map((team) => (
              <option key={team} value={`equipe:${team}`}>
                {t('équipe {name}', { name: team })}
              </option>
            ))}
            {roles.map((r) => (
              <option key={r} value={`role:${r}`}>
                {t('rôle {name}', { name: r })}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="button-secondary" disabled={busy || !model.trim()}>
          {t('Changer le modèle')}
        </button>
      </form>
      {message && (
        <p className="hint" data-testid="costs-message">
          {message}
        </p>
      )}
      {error && <p className="form-error">{error}</p>}
      <PricesForm
        prices={costs.prices}
        busy={busy}
        onSave={(prices) =>
          run(async () => {
            await api.setPrices(prices);
            return t('Tarifs enregistrés');
          })
        }
      />
      {costs.levels.length > 0 && <LevelTable costs={costs} />}
      {costs.projects.map((project) => (
        <ProjectTable key={project.id} project={project} busy={busy} onRun={run} />
      ))}
      {costs.removed.length > 0 && (
        <section className="costs-project" data-testid="costs-removed">
          <h3>
            {t('Agents supprimés')}{' '}
            <span className="hint">
              {t('{n} aujourd’hui, comptés dans le total', {
                n: millions(costs.removed.reduce((sum, a) => sum + a.today.weighted, 0)),
              })}
            </span>
          </h3>
          <ul>
            {costs.removed.map((agent) => (
              <li key={`${agent.project}/${agent.name}`}>
                {t('{agent} ({details}) : {n}', {
                  agent: agent.name,
                  details: [agent.project, agent.role, agent.model].filter(Boolean).join(', '),
                  n: millions(agent.today.weighted),
                })}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** Price of each model in dollars per million input tokens, edited here and kept in the settings. */
function PricesForm({
  prices,
  busy,
  onSave,
}: {
  prices: Record<string, number>;
  busy: boolean;
  onSave: (prices: Record<string, number | null>) => Promise<void>;
}) {
  const [edited, setEdited] = useState<Record<string, string>>({});
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const shown = (model: string) => edited[model] ?? String(prices[model]);
  const number = (text: string) => Number(text.trim().replace(',', '.'));
  const changed = Object.keys(edited).filter(
    (m) => edited[m]!.trim() !== '' && number(edited[m]!) !== prices[m],
  );
  const adding = name.trim() !== '' && price.trim() !== '';
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const body: Record<string, number | null> = {};
    for (const model of changed) body[model] = number(edited[model]!);
    if (adding) body[name.trim()] = number(price);
    void onSave(body).then(() => {
      setEdited({});
      setName('');
      setPrice('');
    });
  };
  return (
    <form className="costs-form costs-prices" data-testid="costs-prices" onSubmit={submit}>
      <h3>
        {t('Tarifs des modèles')}{' '}
        <span className="hint">
          {t('$ par million de jetons d’entrée, au nom ou à un morceau du nom')}
        </span>
      </h3>
      {Object.keys(prices).map((model) => (
        <label key={model}>
          {model}
          <input
            inputMode="decimal"
            value={shown(model)}
            onChange={(e) => setEdited((x) => ({ ...x, [model]: e.target.value }))}
          />
          <button
            type="button"
            className="button-secondary"
            disabled={busy}
            title={t(
              'Retire le modèle (les trois modèles de départ reviennent à leur valeur par défaut)',
            )}
            onClick={() => void onSave({ [model]: null })}
          >
            {t('Retirer')}
          </button>
        </label>
      ))}
      <label>
        {t('Nouveau modèle')}
        <input value={name} placeholder="kimi-k3" onChange={(e) => setName(e.target.value)} />
        <input
          inputMode="decimal"
          value={price}
          placeholder={t('$ / M')}
          onChange={(e) => setPrice(e.target.value)}
        />
      </label>
      <button
        type="submit"
        className="button-secondary"
        disabled={busy || (changed.length === 0 && !adding)}
      >
        {t('Valider les tarifs')}
      </button>
    </form>
  );
}

/** What the tasks of each difficulty level cost, to compare the grid with a single model. */
function LevelTable({ costs }: { costs: CostsResponse }) {
  return (
    <section className="costs-project" data-testid="costs-levels">
      <h3>
        {t('Coût par niveau de difficulté')}{' '}
        <span className="hint">
          {costs.cost
            ? t('{n} aujourd’hui', { n: dollars(costs.cost) })
            : t('prix des modèles à renseigner')}
        </span>
      </h3>
      <table className="costs-levels">
        <thead>
          <tr>
            <th>{t('Niveau')}</th>
            <th>{t('Agents')}</th>
            <th>{t('Aujourd’hui')}</th>
            <th>{t('Total')}</th>
          </tr>
        </thead>
        <tbody>
          {costs.levels.map((row) => (
            <tr key={row.level ?? 0} data-level={row.level ?? 0}>
              <td>{LEVEL_NAMES[row.level ?? 0]}</td>
              <td>{row.agents}</td>
              <td>
                {millions(row.weightedToday)} · {dollars(row.costToday)}
              </td>
              <td>
                {millions(row.weightedTotal)} · {dollars(row.costTotal)}
                {row.unpriced > 0 ? t(' ({n} sans tarif)', { n: row.unpriced }) : ''}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function ProjectTable({
  project,
  busy,
  onRun,
}: {
  project: ProjectCosts;
  busy: boolean;
  onRun: (action: () => Promise<string | undefined>) => Promise<void>;
}) {
  if (project.agents.length === 0) return null;
  const agents = [...project.agents].sort((a, b) => b.today.weighted - a.today.weighted);
  return (
    <section className="costs-project" data-project={project.id}>
      <h3>
        {project.name}{' '}
        <span className="hint">
          {t('{n} aujourd’hui', { n: millions(project.today.weighted) })}
          {project.cost ? ` · ${dollars(project.cost)}` : ''}
        </span>
      </h3>
      <ul className="tools-list">
        {agents.map((agent) => (
          <AgentRow key={agent.id} project={project.id} agent={agent} busy={busy} onRun={onRun} />
        ))}
      </ul>
    </section>
  );
}

function AgentRow({
  project,
  agent,
  busy,
  onRun,
}: {
  project: string;
  agent: AgentCosts;
  busy: boolean;
  onRun: (action: () => Promise<string | undefined>) => Promise<void>;
}) {
  const long = agent.context >= LONG_CONTEXT;
  const empty = () => {
    if (
      !window.confirm(
        t(
          'Vider le contexte de {name} ? Il écrit d’abord sa passation, puis reprend sa tâche avec un contexte propre. À faire quand il a fini son travail en cours.',
          { name: agent.name },
        ),
      )
    ) {
      return;
    }
    void onRun(async () => {
      await api.resetAgent(project, agent.id);
      return t('{name} écrit sa passation, puis son contexte sera vidé', { name: agent.name });
    });
  };
  return (
    <li data-agent={agent.id}>
      <div className="tools-head">
        <strong>{agent.name}</strong>
        <span className="hint">
          {[
            agent.role,
            agent.difficulty ? t('difficulté {n}', { n: agent.difficulty }) : undefined,
            agent.model ?? (agent.measured ? t('modèle par défaut') : agent.ai),
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
        {agent.measured && (
          <button
            type="button"
            className="button-secondary"
            disabled={busy}
            title={t('Il écrit sa passation, sa session est vidée, puis il reprend sa tâche')}
            onClick={empty}
          >
            {t('Vider le contexte')}
          </button>
        )}
      </div>
      {agent.measured ? (
        <div>
          {t('Aujourd’hui {today} ({turns} réponses) · total {total}', {
            today: `${millions(agent.today.weighted)}${agent.cost !== undefined ? ` (${dollars(agent.cost)})` : ''}`,
            turns: agent.today.turns,
            total: `${millions(agent.total.weighted)}${agent.totalCost !== undefined ? ` (${dollars(agent.totalCost)})` : ''}`,
          })}{' '}
          ·{' '}
          <span className={long ? 'costs-long' : undefined}>
            {t('contexte {n}', { n: thousands(agent.context) })}
          </span>
          {agent.resets ? t(' · vidé {n} fois', { n: agent.resets }) : ''}
        </div>
      ) : (
        <div className="hint">
          {t('Non mesuré : seules les conversations de Claude Code le sont.')}
        </div>
      )}
    </li>
  );
}
