import { useState } from 'react';
import { api } from '../lib/api';
import { rich, t } from '../lib/i18n';
import { Modal } from './Modal';
import { TerminalPane } from './TerminalPane';

interface Props {
  baseBranch: string;
  onClose: () => void;
}

/** What the IDE is for and how to use it, in a few short sections. */
export function HelpDialog({ baseBranch, onClose }: Props) {
  return (
    <Modal title={t('Aide')} onClose={onClose} wide className="help-modal">
      <Guide />
      <div className="help">
        <section>
          <h3>{t('Le principe')}</h3>
          <p>
            {t(
              'Plusieurs IA de code travaillent en même temps sur le même projet, sans se marcher dessus. Chaque agent a :',
            )}
          </p>
          <ul>
            <li>
              {t(
                'son terminal, où tourne l’IA de votre choix (Claude Code, Codex, Gemini, Aider…) ;',
              )}
            </li>
            <li>
              {rich('sa propre copie du projet (un worktree git), sur sa branche {branch} ;', {
                // i18n-ignore : name of a branch
                branch: <code>agent/…</code>,
              })}
            </li>
            <li>{t('son build automatique, relancé à chaque modification ;')}</li>
            <li>{t('son aperçu en direct, qui ne montre que du code qui compile.')}</li>
          </ul>
          <p>
            {rich(
              'Quand le travail d’un agent vous convient, vous le fusionnez dans {base}, puis vous poussez sur GitHub.',
              { base: <code>{baseBranch}</code> },
            )}
          </p>
        </section>

        <section>
          <h3>{t('Démarrer')}</h3>
          <p className="hint">
            {t(
              'En haut à droite : le micro pour la voix, la loupe pour le zoom au survol, la note pour la musique, la cloche pour les notifications, la roue dentée pour les réglages et le point d’interrogation pour cette aide. La flèche à côté de « + Terminal » choisit son type (PowerShell, Git Bash…).',
            )}
          </p>
          <ol>
            <li>{t('Cliquez sur « + Nouvel agent ».')}</li>
            <li>
              {t(
                'Donnez un nom et une tâche, choisissez l’IA, son modèle si besoin (dans la liste des modèles que l’IA annonce, ou « Autre… ») et le terminal. Ces choix sont repris pour l’agent suivant.',
              )}
            </li>
            <li>{t('L’IA démarre dans le terminal de l’agent : écrivez-lui votre demande.')}</li>
          </ol>
          <p>
            {t(
              'Le temps de la copie du projet, du premier build et du démarrage de l’IA, une carte en bas à gauche montre chaque agent en création, son rôle et où il en est.',
            )}
          </p>
          <p className="hint">{t('Pour essayer sans IA, choisissez un agent factice.')}</p>
        </section>

        <section>
          <h3>{t('De l’idée au projet')}</h3>
          <ul>
            <li>
              {t(
                '« Nouveau projet » demande d’abord si votre idée est prête. Si oui : le suivi (Kanban intégré, Jira ou sans tableau), les équipes, puis le lancement.',
              )}
            </li>
            <li>
              {t(
                'Sinon, des agents l’étudient. Suivez-les et répondez-leur sur la page « Idées », dans l’onglet Direction. L’étude conseille les équipes ; ensuite, vous gardez l’idée pour plus tard, demandez un POC ou lancez le projet.',
              )}
            </li>
            <li>
              {t(
                'Chaque projet créé reçoit une documentation de départ : spec, ADR, feuille de route, runbook, tutoriel et changelog. Le chef de projet propose de la compléter.',
              )}
            </li>
          </ul>
        </section>

        <section>
          <h3>{t('Suivre le travail')}</h3>
          <ul>
            <li>
              {t(
                'La frise sous la barre du haut a un point par agent : rouge, son IA attend votre réponse ; orange, erreur ou conflit ; bleu, elle travaille ; vert, prêt à fusionner ; gris, au repos. Survolez pour le détail, cliquez pour aller à l’agent.',
              )}
            </li>
            <li>
              {t(
                'Quand l’IA d’un agent s’arrête toute seule, Polyagent le voit en moins d’une minute : point orange « IA arrêtée », message sous son terminal et notification si vous les avez activées. « Relancer l’IA » la fait repartir sur sa conversation. Polyagent ne la relance jamais seul, pour ne pas dépenser de jetons en boucle ; les questions et comptes rendus qui l’attendaient sont gardés.',
              )}
            </li>
            <li>
              {t(
                'Le badge passe à « Build réussi » ou « Erreur de build ». Avec « Auto-correction », les erreurs sont renvoyées à l’IA dans son terminal.',
              )}
            </li>
            <li>
              {t(
                'Aperçu : l’application en direct. « Ouvrir dans un onglet » l’affiche en grand, avec accès au backend du projet.',
              )}
            </li>
            <li>
              {rich(
                'Schéma : un nœud par fichier de {src}, coloré selon son état. Cliquez un nœud pour lire ou modifier le fichier, ou « Pointer un élément » dans l’aperçu pour retrouver le fichier qui l’affiche. Cinq vues : « Projet » (tout le projet et ce que chaque agent y change), « Plan » (les étapes du plan validé et où elles en sont), « Tableau » (les cartes et le sprint), « Métier » (les règles que vous avez validées) et « Agent ».',
                { src: <code>src/</code> },
              )}
            </li>
            <li>
              {t(
                'Les boutons « Schéma » et « Aperçu » de la barre du haut affichent ou masquent chacun sa partie. Leurs petites icônes en haut à droite les mettent en plein écran (Échap pour revenir) ou les réduisent en petit carré dans le coin, toujours en direct : touchez le carré pour l’agrandir.',
              )}
            </li>
            <li>
              {rich(
                '« Fichiers » (ou Ctrl+P) : tout le dépôt, pas seulement l’application web, sans passer par un agent. En haut du panneau, choisissez la branche de base (lecture seule) ou le dossier d’un agent, où vous pouvez modifier et enregistrer (Ctrl+S). Cherchez par nom, ou cochez « contenu » pour chercher dans les fichiers. Un fichier Markdown s’affiche mis en forme. Les fichiers de secrets ({env}, clés, jetons) n’y sont jamais. Comme Win + flèche : Ctrl+Alt+← ou → pose le panneau à gauche ou à droite, à côté des terminaux (tirez son bord pour la largeur), Ctrl+Alt+↑ le met en plein écran, Ctrl+Alt+↓ le ferme. ⧉ l’ouvre dans une fenêtre à part, à placer où vous voulez.',
                { env: <code>.env</code> },
              )}
            </li>
            <li>
              {t(
                'Dans la vue « Plan », une étape dont un agent travaille porte un anneau vert qui tourne. Chaque étape dit aussi « À valider par la personne » (une réponse, une autorisation, une branche prête à fusionner ou un build abandonné) ou « Avance seule ». Rester 3 secondes sur une étape l’agrandit (réglage « Zoom au survol »).',
              )}
            </li>
            <li>
              {t(
                'Chaque agent montre un badge de difficulté (1 à 4, du bleu au rouge) avec son modèle. Le chef de projet fixe la difficulté, et le modèle vient de la table des Réglages.',
              )}
            </li>
            <li>{t('Replay : rejoue la construction étape par étape.')}</li>
          </ul>
        </section>

        <section>
          <h3>{t('Bureau')}</h3>
          <ul>
            <li>
              {t(
                '« Bureau », en haut, montre vos agents dans un open space, à la place des terminaux. Le même bouton ramène aux terminaux ; rien ne s’arrête.',
              )}
            </li>
            <li>
              {t(
                'À son bureau, l’agent travaille (écran rouge : une erreur). La main levée, il attend votre réponse, et sa question est écrite au-dessus de lui. Un dossier à la main, son travail est prêt à fusionner. Endormi, il est en veille.',
              )}
            </li>
            <li>
              {t(
                'Survolez quelqu’un pour lire ce qu’il fait, cliquez pour ouvrir son terminal à côté et lui parler.',
              )}
            </li>
            <li>
              {t(
                'Le tableau blanc a une note par agent : bleu au travail, jaune en attente, rouge en erreur, vert prêt à fusionner.',
              )}
            </li>
            <li>
              {t(
                'Au repos, ils se promènent, prennent un café ou discutent. C’est un décor, comme le chat : aucun jeton dépensé.',
              )}
            </li>
          </ul>
        </section>

        <section>
          <h3>{t('Tableau et Jira')}</h3>
          <ul>
            <li>
              {t(
                'Vue « Tableau » : les cartes avancent avec leurs agents, de « Backlog » à « Terminé ». Une carte n’est terminée qu’une fois sa branche fusionnée et ses critères cochés.',
              )}
            </li>
            <li>
              {t(
                'Le chef de projet propose les cartes et le sprint en brouillon au-dessus du tableau : gardez, modifiez ou retirez chaque carte, puis créez-les.',
              )}
            </li>
            <li>
              {t(
                'Réglages > Jira connecte votre compte. Le tableau peut suivre un projet Jira ; les écritures demandées par le directeur attendent votre accord.',
              )}
            </li>
          </ul>
        </section>

        <section>
          <h3>{t('Pause, Auto et agents finis')}</h3>
          <ul>
            <li>
              {t(
                '« Autonomie » laisse le directeur mener les cartes déjà sur le tableau, jusqu’à « À valider » : il répond au chef de projet et aux agents à votre place. Fusionner, pousser, supprimer, mettre en ligne, dépenser, les clés, les données personnelles et les règles métier restent à vous. Le bouton montre chacune de ses décisions, avec sa raison, et permet de reprendre la main. Il faut un directeur et au moins une carte à faire. Le même bouton, dans l’onglet Direction, vaut pour chaque projet ouvert.',
              )}
            </li>
            <li>
              {t(
                'Avec « Projet complet », vous donnez un but et des critères de fin (« c’est fini quand… ») : le directeur crée les cartes qu’il faut, dix ouvertes au plus, et le chef de projet les suit. Elles portent « créée par le directeur » et se retirent d’un clic. Il ne coche aucun critère : c’est vous qui dites si le but est atteint. Les jetons partent plus vite.',
              )}
            </li>
            <li>
              {t(
                '« Pause » (puis « Reprendre ») coupe l’alerte « à l’arrêt » du projet tant que vous ne reprenez pas. La pause tombe aussi quand un agent se remet au travail.',
              )}
            </li>
            <li>
              {rich(
                '« Auto » valide à votre place les demandes d’autorisation d’une commande qui lit ou vérifie le projet ({status}, {ls}, {test}, {lint}…). Il est éteint par défaut et après chaque redémarrage. Il ne valide jamais une installation, une suppression, un push, un fichier à modifier ni internet. Chaque validation est écrite dans l’historique de l’agent ; survolez le bouton pour les dernières.',
                {
                  status: <code>git status</code>,
                  ls: <code>ls</code>,
                  test: <code>pnpm test</code>,
                  lint: <code>pnpm lint</code>,
                },
              )}
            </li>
            <li>
              {rich(
                'Un agent est fini quand sa branche est fusionnée et qu’il n’a rien en attente. « Fermer les finis (N) » les supprime, après confirmation. Le directeur, le chef de projet ou un chef d’équipe peuvent aussi fermer un agent fini (outil {tool}), jamais un agent au travail ni non fusionné.',
                { tool: <code>fermer_agent</code> },
              )}
            </li>
            <li>
              {t(
                'Le directeur et les chefs reçoivent une durée estimée pour chaque tâche, d’après les tâches du même rôle et de la même difficulté déjà faites. Rien ne s’affiche avant deux tâches comparables.',
              )}
            </li>
          </ul>
        </section>

        <section>
          <h3>{t('Valider')}</h3>
          <ul>
            <li>
              {t('« Diff et commit » pour relire puis enregistrer (refusé si le build échoue).')}
            </li>
            <li>
              {rich(
                '« Fusionner » amène la branche de l’agent dans {base}, seulement si le build passe après fusion. En cas de conflit, l’IA reçoit la liste des fichiers.',
                { base: <code>{baseBranch}</code> },
              )}
            </li>
            <li>
              {rich('Le bouton {button} en haut règle le dépôt distant et pousse.', {
                button: <code>{baseBranch} · N</code>,
              })}
            </li>
          </ul>
        </section>

        <section>
          <h3>{t('En équipe')}</h3>
          <ul>
            <li>
              {t(
                'Dans « + Nouvel agent », choisissez un rôle d’une équipe : dev (architecte, développeurs, testeur, relecteur, sécurité), design (UX, UI, textes), marketing (rédacteur, SEO, traducteur), juridique (DPO, juristes IA, licences et marketing) ou recherche et innovation (veilleur, critique, innovateur, coach de compétences). L’IA reçoit ses consignes et sa tâche toute seule.',
              )}
            </li>
            <li>
              {t(
                '« Chef de projet » : cochez les équipes du projet et donnez-lui un objectif, ou laissez l’objectif vide. Il lit d’abord la documentation du projet (README, CLAUDE.md, dossier docs) ; sans objectif, il dit où en est le projet et propose la suite. Il propose un plan, attend votre « oui » (tapez o puis Entrée dans son terminal), puis crée le chef de chaque équipe utile. Dès votre « oui », le plan s’affiche dans le schéma (vue « Plan ») et suit le travail de chaque étape. Chaque chef d’équipe crée et suit ses agents, puis lui rend compte. Personne ne fusionne à votre place : c’est vous qui validez.',
              )}
            </li>
            <li>
              {t(
                'Les demandes d’autorisation des agents (une commande, un fichier à modifier) arrivent dans le terminal du chef de projet : répondez-lui « oui », « non » ou le numéro du choix, il le transmet à l’agent.',
              )}
            </li>
            <li>
              {t(
                'Le badge « Chef de projet · équipes » de son panneau change les équipes. La frise groupe les agents par équipe, chef en tête.',
              )}
            </li>
            <li>
              {t(
                'Pour écrire à un agent : « Dis au chef de projet : … », « Dis au chef design : … », « Demande au testeur de … », « Réponds oui à l’agent 2 ».',
              )}
            </li>
            <li>
              {t(
                'Les équipes juridique, design et marketing proposent des règles métier, avec leur source. Le directeur (sans lui, le chef de projet) vous les présente : répondez oui ou non. Celles que vous validez s’affichent dans la vue « Métier », et les développeurs les suivent.',
              )}
            </li>
            <li>
              {t(
                'La première fois dans un dossier, Claude Code demande s’il peut lui faire confiance : l’agent attend votre réponse dans son terminal.',
              )}
            </li>
          </ul>
        </section>

        <section>
          <h3>{t('À la voix')}</h3>
          <p>
            {t(
              'Bouton « Voix », puis par exemple : « Fais-moi le point », « Montre-moi le nœud App », « Ouvre le fichier Commande », « Fusionne l’agent 1 ». Fusionner, pousser, annuler ou supprimer demandent un « oui ».',
            )}
          </p>
          <ul>
            <li>
              {t(
                'Tant que le directeur est lancé, ce que vous dites va à lui : parlez librement, il vous répond à voix haute. Une phrase qui commence par « commande » reste une commande rapide, comme celles ci-dessus. Réglages > Voix change ce choix, et qui vous écoute : le navigateur ou Whisper.',
              )}
            </li>
            <li>
              {t('Touchez « Parler » une fois et parlez : la phrase part quand vous vous taisez.')}
            </li>
            <li>
              {t(
                'Au clavier, maintenez la barre d’espace (en dehors d’un terminal ou d’un champ de texte).',
              )}
            </li>
            <li>
              {t(
                'Cochez « Dis Polyagent » dans le panneau Voix : l’IDE écoute en permanence et répond à « Dis Polyagent, fais-moi le point ». Le point rouge sur « Voix » montre que l’écoute est active.',
              )}
            </li>
            <li>
              {rich(
                '« Annonces vocales » : Polyagent dit à voix haute un compte rendu, une question d’agent ou un projet à l’arrêt. Les questions passent en premier. Le directeur peut aussi parler avec ses mots (outil {tool}).',
                { tool: <code>parler</code> },
              )}
            </li>
            <li>
              {t(
                '« Écouter ma réponse » : après une question dite à voix haute, le micro s’ouvre seul. Votre réponse part à l’agent qui a posé la question. Ces deux cases sont décochées au départ.',
              )}
            </li>
            <li>
              {t(
                'Réglages > Voix choisit qui lit : le navigateur (gratuit, toujours là), Piper (voix locale de la pile Docker, si elle est lancée) ou OpenAI, avec votre clé. Avec OpenAI, les phrases dites quittent le PC. « Essayer la voix » lit une phrase et dit ce qui ne va pas.',
              )}
            </li>
          </ul>
        </section>

        <section>
          <h3>{t('Votre projet et GitHub')}</h3>
          <p>
            {t(
              'Sans réglage, l’IDE travaille sur un projet de démo. Le bouton « Réglages » (ou le nom du projet, en haut) choisit le projet :',
            )}
          </p>
          <ul>
            <li>
              {rich(
                '« Ouvrir un dossier » : un dépôt déjà cloné sur ce PC, par exemple {folder}. Son historique et son GitHub sont gardés.',
                { folder: <code>{t('C:/projets/mon-projet')}</code> },
              )}
            </li>
            <li>
              {t('« Cloner depuis GitHub » : choisissez un de vos dépôts ou collez son adresse.')}
            </li>
            <li>
              {t(
                'Avec « Nouveau projet », décrivez votre idée, choisissez votre suivi et vos équipes, puis décidez si le chef de projet et le directeur doivent démarrer. « Démarrage guidé », sur l’écran d’accueil, connecte vos IA, GitHub et Jira, puis enchaîne sur votre projet.',
              )}
            </li>
          </ul>
          <p>
            {rich(
              'L’IDE trouve seul le dossier de l’application web, comme {frontend} dans un dépôt avec backend : seul le front est compilé, prévisualisé et dessiné en schéma. Un dépôt sans application web s’ouvre aussi, sans build ni aperçu. Les agents d’un projet s’arrêtent quand vous en ouvrez un autre et reviennent quand vous le rouvrez. Au retour, chaque IA redémarre seule : Claude Code reprend sa conversation là où elle en était.',
              { frontend: <code>frontend</code> },
            )}
          </p>
          <p>
            {t(
              'Plusieurs projets peuvent rester ouverts, un par onglet sous la barre du haut : « + » en ouvre un autre à côté, × le ferme. Les projets des autres onglets continuent, avec leurs agents ; un point rouge sur un onglet signale une IA qui attend votre réponse, et l’onglet écrit « chef : attend », « chef : IA arrêtée » ou « à l’arrêt » quand son chef de projet est bloqué ou que plus personne n’y travaille. Dans l’onglet Direction, une ligne par projet dit ce que fait son chef de projet, les bloqués en premier : un clic y mène. Seul l’onglet devant fait tourner ses aperçus, pour garder la mémoire : ceux des autres reprennent quand vous les choisissez. Au lancement suivant, tous les onglets ouverts reviennent, Direction comprise.',
            )}
          </p>
          <p>
            {t(
              'Le bouton « Direction », à gauche des onglets, ouvre l’onglet Direction. Créez-y le directeur (bouton « Directeur ») : il suit tous les projets, reçoit les comptes rendus des chefs de projet et les demandes des agents, et vous présente les règles métier à valider. Répondez-lui dans son terminal ou à la voix, il transmet. Il prépare aussi vos projets avec vous (équipes, Jira, découpage en cartes). Il ne code pas et ne fusionne rien.',
            )}
          </p>
          <p>
            {t(
              'À côté, le bouton « Compétences » crée le responsable des compétences : il interroge les coachs de compétences de chaque projet et propose de meilleures fiches de rôle. Chaque proposition refait des tâches de référence au banc d’essai, ancienne et nouvelle fiche côte à côte. Dans Réglages > Compétences, vous comparez, appliquez une version meilleure ou égale, refusez, et revenez à la précédente d’un clic.',
            )}
          </p>
          <p>
            {t(
              'Le bouton « Coûts » crée le directeur financier : il suit les jetons de chaque agent, vous alerte au-delà du budget du jour, change les modèles en lot et fait vider les contextes trop longs entre deux tâches, avec votre accord. Réglages > Coûts montre les mêmes chiffres. Lui et le responsable des compétences rendent compte au directeur.',
            )}
          </p>
          <p>
            {t(
              'Pour cloner un dépôt privé et pousser, enregistrez un jeton GitHub dans l’onglet GitHub des réglages. Il reste sur ce PC et n’est envoyé qu’à github.com.',
            )}
          </p>
          <p>
            {t(
              'L’équipe juridique lit la loi par OpenLegi (Légifrance, EUR-Lex) : enregistrez votre jeton OpenLegi dans l’onglet OpenLegi avant de créer ses agents.',
            )}
          </p>
          <p>
            {t(
              'Chaque rôle reçoit aussi des outils gratuits (documentation à jour, navigateur, audit d’accessibilité, sécurité, recherche) : l’onglet Outils les liste, dit s’il manque un programme, et donne les plugins Claude Code à installer une fois.',
            )}
          </p>
        </section>

        <section>
          <h3>{t('Musique d’ambiance')}</h3>
          <p>
            {t(
              'La note de musique, en haut à droite, lance une musique jouée par les agents au travail, dans tous les projets ouverts. Chacun a son instrument et joue les lignes de code qu’il écrit ; la harpe salue un build réussi, le cor signale un build rouge. L’harmonie s’inspire de Satie et de Pachelbel. Cliquez sur la note pour la lancer, régler le volume ou la couper ; passez la souris dessus pour voir qui joue.',
            )}
          </p>
          <p>
            {t(
              'La note avec une flèche, juste à côté, rejoue la musique du projet affiché, du début à aujourd’hui, en une à trois minutes. Une petite fenêtre montre l’avancement et qui joue, avec « Pause » et « Arrêter ». Les agents fermés depuis jouent aussi ; pour les plus anciens, ce sont les commits du projet. La musique en direct se tait pendant ce temps, puis reprend.',
            )}
          </p>
        </section>

        <section>
          <h3>{t('Langue et apparence')}</h3>
          <p>
            {t(
              'La langue de l’interface (français ou anglais) se choisit sur l’écran d’accueil ou dans Réglages > Apparence, avec le thème. Chaque appareil garde les siens.',
            )}
          </p>
        </section>

        <section>
          <h3>{t('Terminaux')}</h3>
          <p>
            {t(
              "Le menu à côté de « + Terminal » choisit le type des nouveaux terminaux (PowerShell, Git Bash…). « Zoom au survol » agrandit le terminal sous la souris au bout de 3 secondes (et, dans le schéma du plan, l'étape sous la souris). En bas de chaque terminal d’agent, le « bloc de discours » est l’endroit où écrire : le curseur s’y place seul, Entrée envoie, Maj+Entrée passe à la ligne. Le bouton à côté de × met un terminal en plein écran ; ce bouton ou la croix le remettent dans la grille (en plein écran, la croix ne supprime jamais l’agent). Sur téléphone, glissez le doigt sur un terminal pour remonter dans la conversation. Le terminal du chef de projet est toujours le premier.",
            )}
          </p>
          <p>
            {t(
              'Le nombre de terminaux ouverts en même temps est limité (Réglages > Projet, tous les onglets ensemble). Quand le quota d’une IA dépasse le seuil (Réglages > Projet, 90 % par défaut) et qu’aucune autre IA n’est disponible, ses agents écrivent leur passation et se mettent en veille ; ils reprennent seuls au retour du quota. Si une autre IA prend la suite d’un agent, elle reçoit sa passation, ou la fin de sa conversation (Claude Code et Codex) quand l’ancienne IA ne répond plus. À la limite de terminaux, Polyagent met en veille l’agent au repos depuis le plus longtemps : son terminal se ferme, sa branche et sa conversation restent. Il se réveille dès qu’on lui écrit, ou par son bouton « Réveiller ». Les agents d’un onglet en arrière-plan au repos depuis 10 minutes s’endorment aussi. Un chef de projet et le directeur ne sont jamais mis en veille. Si personne ne peut s’endormir, le nouvel agent attend son tour et démarre seul dès qu’un terminal se libère.',
            )}
          </p>
        </section>

        <p className="hint">
          {rich(
            'Plus de détails dans le dépôt Polyagent : {install} pour installer et essayer, {runbook} en cas de souci.',
            { install: <code>docs/installation.md</code>, runbook: <code>docs/runbook.md</code> },
          )}
        </p>
      </div>
    </Modal>
  );
}

/**
 * The guide (ADR-0028): an AI of the Direction tab that reads Polyagent's documentation and
 * its state now, and answers here. It changes nothing.
 */
function Guide() {
  const [guide, setGuide] = useState<{ terminalId: string; name: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const open = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const { agent } = await api.guide();
      if (!agent.terminalId) throw new Error(t('Le guide n’a pas de terminal'));
      setGuide({ terminalId: agent.terminalId, name: agent.name });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  if (guide) {
    return (
      <div className="help-guide" data-testid="guide-panel">
        <TerminalPane
          terminalId={guide.terminalId}
          title={t('{name} : posez votre question', { name: guide.name })}
          closeLabel={t('Masquer le guide')}
          onClose={() => setGuide(undefined)}
          testId="guide-terminal"
          messageBox={guide.terminalId}
        />
      </div>
    );
  }
  return (
    <div className="help-guide-ask">
      <p>
        {t(
          'Une question sur Polyagent ? Le guide, une IA en lecture seule, lit cette documentation et l’état de vos onglets, puis vous répond ici. Il ne modifie rien.',
        )}
      </p>
      <button
        type="button"
        className="button"
        data-testid="guide-button"
        disabled={busy}
        onClick={() => void open()}
      >
        {busy ? t('Ouverture…') : t('Demander au guide')}
      </button>
      {error && <p className="form-error">{error}</p>}
    </div>
  );
}
