import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  TRACKING,
  type SettingsResponse,
  type Tracking,
  type MyAisResponse,
  type JiraTestResponse,
  type IdeaPlan,
  type WhiteboardIdea,
} from '@multi-ide/shared';
import { api, jiraAccessChanged } from '../lib/api';
import { rich, t } from '../lib/i18n';
import { LanguageSwitch } from './LanguageSwitch';
import { AddAi } from './MyAisSettings';
import './assistant.css';

type Props = {
  onClose: () => void;
} & (
  | {
      installation: true;
      onNew?: () => void;
      onProject?: never;
      onQuick?: never;
      onBoard?: never;
      onStudy?: never;
      idea?: never;
    }
  | {
      installation?: false;
      onProject: (id: string, started: boolean, warning?: string) => void;
      onQuick: (action: 'ouvrir' | 'nouveau') => void;
      onBoard?: () => Promise<void>;
      /** Opens the whiteboard on an idea whose study was asked (ADR-0076). */
      onStudy: (idea: WhiteboardIdea) => Promise<void>;
      idea?: WhiteboardIdea;
      onNew?: never;
    }
);

const TITLES = {
  ai: t('Bienvenue dans Polyagent'),
  git: t('Git et GitHub'),
  tracking: t('Suivi du travail'),
  preferences: t('Préférences'),
  summary: t('Récapitulatif'),
  idea: t('Votre idée'),
  study: t('Votre idée est-elle prête ?'),
  teams: t('Équipe et IA'),
};
const SETUP = ['ai', 'git', 'tracking', 'preferences', 'summary'] as const;
const PROJECT = ['idea', 'study', 'tracking', 'teams', 'summary'] as const;
/** An idea already studied is not asked about again. */
const STUDIED = ['idea', 'tracking', 'teams', 'summary'] as const;
/** The teams come from the study, not before it (ADR-0079). */
const BEFORE_STUDY = ['idea', 'study', 'tracking', 'summary'] as const;
/** The longest post-it the server takes. */
const NOTE_LIMIT = 2000;
const MODES = {
  kanban: [
    t('Kanban intégré'),
    t(
      'Déplacez vos tâches entre « À faire », « En cours » et « Terminé ». Aucun compte nécessaire.',
    ),
  ],
  libre: [
    t('Sans tableau'),
    t('Donnez vos objectifs au chef de projet et suivez le travail en discutant avec lui.'),
  ],
  jira: ['Jira', t('Retrouvez les tickets d’un projet Jira existant dans Polyagent.')],
};
const TEAMS = [
  ['dev', t('Développement'), t('Construire et tester le projet')],
  ['design', 'Design', t('Concevoir les écrans et le parcours')],
  ['marketing', 'Marketing', t('Préparer le lancement et les contenus')],
  ['juridique', t('Juridique'), t('Examiner les questions de droit')],
  ['innovation', 'Innovation', t('Explorer et comparer des solutions')],
];

function recommend(text: string) {
  const ids = ['dev'];
  if (/site|appli|interface|écran|boutique|design/i.test(text)) ids.push('design');
  if (/vitrine|boutique|vente|marketing|campagne/i.test(text)) ids.push('marketing');
  if (/juridique|contrat|rgpd|avocat/i.test(text)) ids.push('juridique');
  if (/innovation|prototype|expériment/i.test(text)) ids.push('innovation');
  return ids;
}

/** The title of an idea on the whiteboard: its first words, never cut in the middle of one. */
function ideaTitle(description: string) {
  const line = description
    .trim()
    .split(/\n|(?<=[.!?])\s/)[0]
    .trim();
  return line.length <= 80 ? line : line.slice(0, 80).replace(/\s+\S*$/, '') + '…';
}

function Choice({
  title,
  detail,
  selected,
  change,
  multiple = false,
}: {
  title: string;
  detail: string;
  selected: boolean;
  change: () => void;
  multiple?: boolean;
}) {
  return (
    <label className="assistant-choice">
      <input
        type={multiple ? 'checkbox' : 'radio'}
        name={multiple ? undefined : 'assistant-choice'}
        checked={selected}
        onChange={change}
      />
      <span>
        <strong>{title}</strong>
        <small>{detail}</small>
      </span>
    </label>
  );
}

function Summary({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="assistant-summary">
      {rows.map(([key, value]) => (
        <div key={key}>
          <dt>{key}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Shared loading and modal boundary. The native dialog also covers the whiteboard. */
export function Assistant(props: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [settings, setSettings] = useState<SettingsResponse>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    let gone = false;
    api.settings().then(
      (s) => {
        if (!gone) setSettings(s);
      },
      (err) => {
        if (!gone) setError(message(err));
      },
    );
    return () => {
      gone = true;
      node.close();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className="assistant"
      aria-label={
        !props.installation
          ? t('Création guidée')
          : props.onNew
            ? t('Démarrage guidé')
            : t('Configuration guidée')
      }
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) props.onClose();
      }}
    >
      {settings ? (
        <Steps
          {...props}
          settings={settings}
          setSettings={setSettings}
          busy={busy}
          setBusy={setBusy}
        />
      ) : (
        <div className="assistant-content">
          <p role={error ? 'alert' : 'status'}>{error || t('Chargement des réglages…')}</p>
          <button className="button-secondary" onClick={props.onClose}>
            {t('Fermer')}
          </button>
        </div>
      )}
    </dialog>
  );
}

function Steps({
  installation,
  idea,
  onClose,
  onNew,
  onProject,
  onQuick,
  onBoard,
  onStudy,
  settings,
  setSettings,
  busy,
  setBusy,
}: Props & {
  settings: SettingsResponse;
  setSettings: (s: SettingsResponse) => void;
  busy: boolean;
  setBusy: (b: boolean) => void;
}) {
  const plan = idea?.plan;
  // The rest was chosen before the study: the teams it advises are left (ADR-0079).
  const [step, setStep] = useState<number>(plan && idea?.study ? STUDIED.indexOf('teams') : 0);
  const [error, setError] = useState('');
  const [ais, setAis] = useState<MyAisResponse>();
  const [aiError, setAiError] = useState('');
  const [adding, setAdding] = useState(false);
  const [ai, setAi] = useState('');
  const [wantsChef, setWantsChef] = useState(true);
  const [github, setGithub] = useState(false);
  const [token, setToken] = useState('');
  const [tracking, setTracking] = useState<Tracking>(plan?.tracking ?? settings.tracking);
  const [site, setSite] = useState(settings.jira.site ?? '');
  const [user, setUser] = useState(settings.jira.user ?? '');
  const [jiraToken, setJiraToken] = useState('');
  const [tested, setTested] = useState<JiraTestResponse>();
  const [jira, setJira] = useState(plan?.jira ?? '');
  const [folder, setFolder] = useState(plan?.folder ?? settings.folder);
  const [voice, setVoice] = useState(settings.voice.director);
  const [description, setDescription] = useState('');
  const [name, setName] = useState(plan?.name);
  const [web, setWeb] = useState(plan?.template === 'web');
  const [teams, setTeams] = useState<string[]>();
  /** Asked, never assumed: a study uses the person's AI credit. */
  const [study, setStudy] = useState<boolean>();
  const [innovation, setInnovation] = useState(false);
  /** The idea put on the whiteboard for its study: a second try does not add it again. */
  const drafted = useRef<WhiteboardIdea>(undefined);
  const [complete, setComplete] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const ready = ais?.ais.filter((a) => a.ready && !a.paused) ?? [];
  // Ticked by default, but the box is only shown when an AI can start.
  const startChef = wantsChef && ready.length > 0;
  const suggestion = (idea?.title || description)
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(
      (word) =>
        word && !/^(un|une|le|la|les|de|du|des|pour|ma|mon|je|veux|creer|a|et|d)$/.test(word),
    )
    .slice(0, 5)
    .join('-')
    .slice(0, 60);
  const projectName = (name ?? suggestion).trim();
  const suggested = recommend((idea?.title ?? '') + ' ' + description);
  const advised = idea?.study?.teams;
  const selected = teams ?? advised ?? suggested;
  /** The study comes at the end, once the project's choices are made (ADR-0077). */
  const studying = study === true && ready.length > 0;
  const steps = installation ? SETUP : idea?.study ? STUDIED : studying ? BEFORE_STUDY : PROJECT;
  const topic = steps[step];
  const last = step === steps.length - 1;
  const jiraDirty =
    !!jiraToken || site !== (settings.jira.site ?? '') || user !== (settings.jira.user ?? '');
  const access =
    settings.github.login ||
    (settings.github.token
      ? t('Jeton enregistré, compte non vérifié')
      : settings.github.env
        ? t('Accès fourni au lancement')
        : '');
  const aiNames = ready.map((a) => a.name).join(', ') || t('À configurer plus tard');
  const displayMode = MODES[tracking][0] + (tracking === 'jira' ? ' · ' + (jira || site) : '');
  useEffect(() => {
    let gone = false;
    api.myAis().then(
      (s) => {
        if (!gone) setAis(s);
      },
      (e) => {
        if (!gone) setAiError(message(e));
      },
    );
    return () => {
      gone = true;
    };
  }, []);
  useEffect(() => {
    heading.current?.focus();
  }, [step, complete]);

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  const connectJira = async () => {
    let result: JiraTestResponse;
    if (!settings.jira.token || jiraDirty) {
      if (
        !site.trim() ||
        (!jiraToken.trim() && (!settings.jira.token || site !== settings.jira.site))
      )
        throw new Error(t('Renseignez le site et son jeton Jira.'));
      result = await api.testJira({
        site,
        user,
        ...(jiraToken.trim() ? { token: jiraToken.trim() } : {}),
      });
      const saved = await api.settings();
      setSettings(saved);
      setSite(saved.jira.site ?? '');
      setUser(saved.jira.user ?? '');
      setJiraToken('');
      jiraAccessChanged();
    } else result = await api.testJira();
    setTested(result);
    if (!installation && !result.projects.length)
      throw new Error(
        t('Aucun projet Jira accessible. Vérifiez le compte ou choisissez un autre suivi.'),
      );
  };
  const choices = (): IdeaPlan => ({
    name: projectName,
    folder,
    template: web ? 'web' : 'vide',
    tracking,
    jira: tracking === 'jira' ? jira : undefined,
  });
  const askStudy = async () => {
    if (!drafted.current) {
      const target = idea ?? (await api.addIdea(ideaTitle(description)));
      drafted.current = target;
      for (const text of description.trim().match(new RegExp(`[^]{1,${NOTE_LIMIT}}`, 'g')) ?? []) {
        if (text.trim()) await api.addIdeaNote({ text, idea: target.id });
      }
    }
    await onStudy!(await api.askStudy(drafted.current.id, innovation, choices()));
  };
  const next = () =>
    run(async () => {
      if (topic === 'idea') {
        if (!idea && !description.trim())
          throw new Error(t('Écrivez quelques mots sur votre idée.'));
        if (!/^[\p{L}\p{N}_][\p{L}\p{N}_.-]{0,99}$/u.test(projectName))
          throw new Error(t('Utilisez un nom de dossier sans espace, par exemple mon-projet.'));
      }
      if (topic === 'git' && github) {
        if (!token.trim())
          throw new Error(t('Collez votre jeton GitHub ou choisissez de travailler sur ce PC.'));
        setSettings(await api.setGitHubToken(token.trim()));
        setToken('');
        setGithub(false);
      }
      if (topic === 'tracking' && tracking === 'jira') {
        if (!tested || jiraDirty) await connectJira();
        if (!installation && !jira) return;
      }
      if (topic === 'teams' && !selected.length)
        throw new Error(t('Choisissez au moins une équipe.'));
      if (!last) {
        setStep(step + 1);
        return;
      }
      if (installation) {
        if (ai && ais && ai !== ready[0]?.id) {
          setAis(await api.orderAis([ai, ...ais.ais.filter((a) => a.id !== ai).map((a) => a.id)]));
        }
        await api.finishInstallation({ folder, tracking, voiceDirector: voice });
        setComplete(true);
      } else if (studying) {
        await askStudy();
      } else {
        const result = await api.guidedProject({
          ...choices(),
          teams: selected,
          ai: ai || undefined,
          description: description.trim(),
          ideaId: idea?.id,
          startChef,
        });
        onProject(result.id, startChef, result.warning);
      }
    });

  const aiPanel = (
    <>
      {aiError && <p role="alert">{aiError}</p>}
      {!ais && !aiError && <p role="status">{t('Recherche des IA installées…')}</p>}
      {ais &&
        (adding ? (
          <AddAi
            state={ais}
            busy={busy}
            onCancel={() => setAdding(false)}
            onAdd={(body) =>
              run(async () => {
                setAis(await api.addAi(body));
                setAdding(false);
              })
            }
          />
        ) : (
          <>
            {(installation || !ready.length) &&
              ais.ais.map((a) =>
                a.ready ? (
                  <Choice
                    key={a.id}
                    title={a.name}
                    detail={
                      a.access === 'cle'
                        ? t('Clé API · paiement à l’usage')
                        : a.access === 'local'
                          ? t('Sur ce PC')
                          : t('Abonnement')
                    }
                    selected={(ai || ready[0]?.id) === a.id}
                    change={() => setAi(a.id)}
                  />
                ) : (
                  <div key={a.id} className="assistant-ai">
                    <strong>{a.name}</strong>
                    <small>{a.paused ? t('En pause') : a.state}</small>
                  </div>
                ),
              )}
            {installation && ready.length > 1 && (
              <small>
                {t(
                  'L’IA sélectionnée sera utilisée en priorité. Les autres pourront prendre le relais.',
                )}
              </small>
            )}
            {!ready.length && (
              <p>{t('Vous pouvez préparer le projet maintenant et connecter une IA plus tard.')}</p>
            )}
            {!installation && ready.length > 0 && (
              <label>
                {t('IA du projet')}
                <select value={ai} onChange={(e) => setAi(e.target.value)}>
                  <option value="">{t('Automatique · {names}', { names: aiNames })}</option>
                  {ready.map((a) => (
                    <option key={a.id} value={a.id}>
                      {t('{name} uniquement', { name: a.name })}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button className="button-secondary" onClick={() => setAdding(true)}>
              {t('Ajouter une IA')}
            </button>
          </>
        ))}
    </>
  );

  if (complete)
    return (
      <div className="assistant-content">
        <h2 tabIndex={-1} ref={heading}>
          {onNew ? t('Tout est prêt pour votre projet') : t('Configuration enregistrée')}
        </h2>
        <p>
          {t(
            'Vos préférences sont enregistrées sur ce PC. Vous pourrez les modifier depuis l’accueil.',
          )}
        </p>
        {onNew && (
          <button className="button" onClick={onNew}>
            {t('Créer un projet')}
          </button>
        )}
        <button className={onNew ? 'link-button' : 'button'} onClick={onClose}>
          {onNew ? t('Revenir à l’accueil') : t('Revenir au projet')}
        </button>
      </div>
    );

  return (
    <>
      <header>
        <span>
          {!installation
            ? t('Nouveau projet')
            : onNew
              ? t('Démarrage guidé')
              : t('Configurer Polyagent')}
        </span>
        <small>{t('Étape {step} sur {total}', { step: step + 1, total: steps.length })}</small>
        <button className="icon-button" disabled={busy} aria-label={t('Fermer')} onClick={onClose}>
          ×
        </button>
      </header>
      <div className="assistant-progress" aria-hidden="true">
        {steps.map((s, i) => (
          <span key={s} className={i <= step ? 'filled' : ''} />
        ))}
      </div>
      <div className="assistant-content" key={step}>
        <h2 tabIndex={-1} ref={heading}>
          {TITLES[topic]}
        </h2>
        <fieldset disabled={busy} className="assistant-fields">
          {topic === 'ai' && (
            <>
              {/* Changing it loads the page again: not while an access is being typed. */}
              {!adding && (
                <div className="assistant-language">
                  <span>{t('Langue')}</span>
                  <LanguageSwitch />
                </div>
              )}
              <p>
                {t(
                  'Quelle IA souhaitez-vous utiliser pour vos projets ? Polyagent recherche vos outils sur ce PC. Vous pouvez aussi ajouter un abonnement, une clé API ou une IA locale.',
                )}
              </p>
              {aiPanel}
              <small>
                {t(
                  'Les accès ajoutés sont enregistrés dès leur validation. Aucun agent ne démarre pendant la configuration.',
                )}
              </small>
            </>
          )}
          {topic === 'git' && (
            <>
              <p>
                {t(
                  'Git conserve les versions de vos fichiers sur ce PC. Un compte GitHub est facultatif pour travailler en local.',
                )}
              </p>
              {access && <p>GitHub · {access}</p>}
              <Choice
                title={access ? t('Garder ma connexion') : t('Travailler sur ce PC')}
                detail={t('Aucun fichier n’est publié automatiquement.')}
                selected={!github}
                change={() => setGithub(false)}
              />
              <Choice
                title={access ? t('Changer de compte GitHub') : t('Connecter GitHub')}
                detail={t('Accéder à vos dépôts privés depuis Polyagent.')}
                selected={github}
                change={() => setGithub(true)}
              />
              {github && (
                <>
                  <label>
                    {t('Jeton d’accès GitHub')}
                    <input
                      type="password"
                      autoComplete="off"
                      value={token}
                      onChange={(e) => setToken(e.target.value)}
                    />
                  </label>
                  <small>
                    {rich(
                      '{link} pour les dépôts souhaités. Il sera vérifié et enregistré à l’étape suivante.',
                      {
                        link: (
                          <a
                            target="_blank"
                            rel="noreferrer"
                            href="https://github.com/settings/personal-access-tokens/new"
                          >
                            {t('Créer un jeton GitHub')}
                          </a>
                        ),
                      },
                    )}
                  </small>
                </>
              )}
            </>
          )}
          {topic === 'tracking' && (
            <>
              <p>
                {installation
                  ? t(
                      'Quel suivi proposer par défaut ? Vous pourrez choisir autrement pour chaque projet.',
                    )
                  : t('Comment voulez-vous suivre ce projet ?')}
              </p>
              {TRACKING.map((t) => (
                <Choice
                  key={t}
                  title={MODES[t][0]}
                  detail={MODES[t][1]}
                  selected={tracking === t}
                  change={() => {
                    setTracking(t);
                    setError('');
                  }}
                />
              ))}
              {tracking === 'jira' && (
                <>
                  {!tested && (
                    <>
                      <label>
                        {t('Adresse du site Jira')}
                        <input
                          placeholder={t('https://entreprise.atlassian.net')}
                          value={site}
                          onChange={(e) => setSite(e.target.value)}
                        />
                      </label>
                      <label>
                        {t('E-mail ou identifiant Jira')}
                        <input value={user} onChange={(e) => setUser(e.target.value)} />
                      </label>
                      <label>
                        {settings.jira.token && site === settings.jira.site
                          ? t('Nouveau jeton (facultatif)')
                          : t('Jeton Jira')}
                        <input
                          type="password"
                          autoComplete="off"
                          value={jiraToken}
                          onChange={(e) => setJiraToken(e.target.value)}
                        />
                      </label>
                      <small>
                        {t(
                          'Sur Jira Cloud, utilisez votre e-mail et un jeton d’API. Sur Jira Server, un jeton personnel suffit. Cet accès sera enregistré pour tous vos projets.',
                        )}
                      </small>
                    </>
                  )}
                  {tested && (
                    <>
                      <p>{t('Connecté en tant que {user}', { user: tested.user })}</p>
                      {!installation && (
                        <label>
                          {t('Projet Jira')}
                          <select value={jira} onChange={(e) => setJira(e.target.value)}>
                            <option value="">{t('Choisir un projet…')}</option>
                            {tested.projects.map((p) => (
                              <option key={p.key} value={p.key}>
                                {p.key} · {p.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      <button
                        className="link-button"
                        onClick={() => {
                          setTested(undefined);
                          setJira('');
                        }}
                      >
                        {t('Modifier la connexion')}
                      </button>
                    </>
                  )}
                </>
              )}
            </>
          )}
          {topic === 'preferences' && (
            <>
              <p>{t('Ces choix s’appliqueront à vos prochains projets.')}</p>
              <label>
                {t('Dossier des projets')}
                <input value={folder} onChange={(e) => setFolder(e.target.value)} />
              </label>
              <Choice
                multiple
                title={t('Discuter avec le directeur à la voix')}
                detail={t(
                  'Quand vous utilisez le micro, le directeur reçoit vos demandes. Sinon, seules les commandes vocales prédéfinies sont utilisées.',
                )}
                selected={voice}
                change={() => setVoice(!voice)}
              />
            </>
          )}
          {topic === 'idea' && (
            <>
              {idea && (
                <p>
                  {rich('{title} · Ses post-it et son étude seront conservés dans le projet.', {
                    title: <strong>{idea.title}</strong>,
                  })}
                  {idea.status === 'etude' &&
                    ` ${t('L’étude n’est pas finie. Attendez-la pour qu’elle soit complète dans le projet.')}`}
                </p>
              )}
              <label>
                {idea
                  ? t('Que souhaitez-vous ajouter ? (facultatif)')
                  : t('Que souhaitez-vous créer ?')}
                <textarea
                  rows={4}
                  maxLength={8000}
                  value={description}
                  placeholder={t(
                    'Par exemple, un site pour ma boutique où les clients peuvent réserver un atelier.',
                  )}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </label>
              <label>
                {t('Nom du dossier du projet')}
                <input
                  value={name ?? suggestion}
                  maxLength={100}
                  placeholder={t('ma-boutique')}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label>
                {t('Point de départ')}
                <select
                  value={web ? 'web' : 'vide'}
                  onChange={(e) => setWeb(e.target.value === 'web')}
                >
                  <option value="vide">{t('Dossier simple avec votre idée')}</option>
                  <option value="web">{t('Application web prête à personnaliser')}</option>
                </select>
              </label>
              <details>
                <summary>{t('Emplacement du projet')}</summary>
                <label>
                  {t('Dossier parent')}
                  <input value={folder} onChange={(e) => setFolder(e.target.value)} />
                </label>
              </details>
              {onQuick && !idea && !description && (
                <div className="assistant-links">
                  {onBoard && (
                    <button className="link-button" onClick={() => void run(onBoard)}>
                      {t('Organiser mes idées sur le tableau blanc')}
                    </button>
                  )}
                  <button className="link-button" onClick={() => onQuick('ouvrir')}>
                    {t('Ouvrir ou cloner un dépôt existant')}
                  </button>
                  <button className="link-button" onClick={() => onQuick('nouveau')}>
                    {t('Création rapide')}
                  </button>
                </div>
              )}
            </>
          )}
          {topic === 'study' && (
            <>
              <p>
                {t(
                  'Une idée peut être incomplète au départ. Souhaitez-vous la faire étudier avant de lancer le projet ?',
                )}
              </p>
              {!ais && !aiError && <p role="status">{t('Recherche des IA installées…')}</p>}
              {ready.length > 0 && (
                <>
                  <Choice
                    title={t('Oui, étudier mon idée d’abord')}
                    detail={t(
                      'Des agents examinent les étapes, le coût, les compétences et les points faibles. Elle démarre à la fin de ces étapes. Vous la lisez sur la page Idées, puis vous choisissez les équipes qu’elle conseille et lancez le projet. L’étude utilise votre abonnement ou votre crédit IA.',
                    )}
                    selected={study === true}
                    change={() => setStudy(true)}
                  />
                  <Choice
                    title={t('Non, continuer avec mon idée')}
                    detail={t('Le chef de projet partira de votre description.')}
                    selected={study === false}
                    change={() => setStudy(false)}
                  />
                  {study && (
                    <Choice
                      multiple
                      title={t('Chercher aussi des améliorations')}
                      detail={t('Un agent de plus regarde les concurrents et les idées voisines.')}
                      selected={innovation}
                      change={() => setInnovation(!innovation)}
                    />
                  )}
                </>
              )}
              {(ais || aiError) && !ready.length && (
                <p>
                  {t(
                    'Une étude demande une IA connectée. Vous pouvez continuer et préparer le projet sans étude.',
                  )}
                </p>
              )}
            </>
          )}
          {topic === 'teams' && (
            <>
              {idea?.status === 'etude' && (
                <p>
                  {t('L’étude n’est pas finie. Attendez-la : elle dira quelles équipes il faut.')}
                </p>
              )}
              <p>
                {advised
                  ? t('Voici les équipes conseillées par l’étude. Ajustez-les si besoin.')
                  : t(
                      'Voici les équipes suggérées d’après votre idée. Choisissez celles qui pourront intervenir.',
                    )}
              </p>
              {TEAMS.map(([id, title, detail]) => (
                <Choice
                  multiple
                  key={id}
                  title={title}
                  detail={detail}
                  selected={selected.includes(id)}
                  change={() =>
                    setTeams(
                      selected.includes(id) ? selected.filter((t) => t !== id) : [...selected, id],
                    )
                  }
                />
              ))}
              {aiPanel}
            </>
          )}
          {last &&
            (installation ? (
              <Summary
                rows={[
                  [
                    t('IA prioritaire'),
                    ready.find((a) => a.id === ai)?.name || ready[0]?.name || aiNames,
                  ],
                  ['GitHub', access || t('Git local uniquement')],
                  [t('Suivi par défaut'), displayMode],
                  [t('Dossier'), folder || settings.folder],
                  [t('Voix'), voice ? t('Directeur et commandes') : t('Commandes uniquement')],
                ]}
              />
            ) : (
              <>
                {idea?.status === 'etude' && !studying && (
                  <p>
                    {t(
                      'L’étude n’est pas finie. Attendez-la pour qu’elle soit complète dans le projet.',
                    )}
                  </p>
                )}
                {studying ? (
                  <p>
                    {t(
                      'L’étude démarre maintenant et aucun projet n’est encore créé. Vos choix sont gardés avec l’idée. L’étude dira quelles équipes il faut : vous les choisirez ensuite avec « Lancer le projet ».',
                    )}
                  </p>
                ) : ready.length > 0 ? (
                  <Choice
                    multiple
                    title={t('Lancer le chef de projet et le directeur')}
                    detail={t(
                      'Le chef proposera un plan. Le directeur suivra le projet depuis l’onglet Direction. Les deux utilisent votre abonnement ou votre crédit IA.',
                    )}
                    selected={startChef}
                    change={() => setWantsChef(!startChef)}
                  />
                ) : (
                  <p>{t('Aucun agent ne sera lancé. Vous pourrez connecter une IA plus tard.')}</p>
                )}
                <Summary
                  rows={[
                    [t('Projet'), projectName],
                    [t('Idée'), [idea?.title, description].filter(Boolean).join(' — ')],
                    [t('Dossier parent'), folder || settings.folder],
                    [t('Départ'), web ? t('Application web') : t('Dossier simple')],
                    [t('Suivi'), displayMode],
                    ...(studying
                      ? []
                      : ([
                          [
                            t('Équipes'),
                            TEAMS.filter(([id]) => selected.includes(id))
                              .map(([, title]) => title)
                              .join(', '),
                          ],
                          [t('IA'), ready.find((a) => a.id === ai)?.name || aiNames],
                        ] as [string, ReactNode][])),
                  ]}
                />
                <small>
                  {t(
                    'Votre idée sera enregistrée dans docs/idee.md, dans le dépôt Git local. N’y mettez pas de clé ni de mot de passe.',
                  )}
                </small>
              </>
            ))}
        </fieldset>
      </div>
      {error && (
        <p role="alert" className="assistant-error">
          {error}
        </p>
      )}
      <footer>
        {step > 0 && (
          <button
            className="button-secondary"
            disabled={busy}
            onClick={() => {
              setStep(step - 1);
              setAdding(false);
              setError('');
            }}
          >
            {t('Précédent')}
          </button>
        )}
        {installation && !last && (
          <button
            className="link-button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await api.finishInstallation({});
                onClose();
              })
            }
          >
            {t('Configurer plus tard')}
          </button>
        )}
        <button
          className="button"
          disabled={
            busy ||
            adding ||
            // Opened on the summary: the AIs decide what the button does.
            (last && !installation && !ais && !aiError) ||
            (topic === 'study' &&
              ((!ais && !aiError) || (ready.length > 0 && study === undefined))) ||
            (topic === 'tracking' && tracking === 'jira' && !!tested && !installation && !jira)
          }
          onClick={() => void next()}
        >
          {busy
            ? t('En cours…')
            : last
              ? installation
                ? t('Terminer')
                : studying
                  ? t('Lancer l’étude')
                  : startChef
                    ? t('Créer et lancer')
                    : t('Créer le projet')
              : topic === 'tracking' && tracking === 'jira' && !tested
                ? t('Vérifier Jira')
                : topic === 'git' && github
                  ? t('Vérifier GitHub')
                  : t('Suivant')}
        </button>
      </footer>
    </>
  );
}
