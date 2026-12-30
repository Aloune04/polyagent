/**
 * The spoken commands in English (ADR-0086). Each sentence is put into the French command the
 * voice assistant already understands: one set of rules, one place where risky ones are confirmed.
 */

const NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

/** The roles as they are said, the longest first. */
const ROLES: [string, string][] = [
  ['project (?:lead|manager)', 'chef de projet'],
  ['design (?:team )?lead', 'chef design'],
  ['(?:dev|development) (?:team )?lead', 'chef dev'],
  ['legal (?:team )?lead', 'chef juridique'],
  ['marketing (?:team )?lead', 'chef marketing'],
  ['(?:research and )?innovation (?:team )?lead', 'chef innovation'],
  ['back[- ]?end (?:developer|dev)', 'dev back'],
  ['front[- ]?end (?:developer|dev)', 'dev front'],
  ['ui designer', 'designer ui'],
  ['ux designer', 'designer ux'],
  ['ux writer', 'redacteur ux'],
  ['marketing writer', 'redacteur marketing'],
  ['skills coach', 'coach competences'],
  ['architect', 'architecte'],
  ['tester', 'testeur'],
  ['reviewer', 'relecteur'],
  ['translator', 'traducteur'],
  ['critic', 'critique'],
  ['innovator', 'innovateur'],
];

/** « the agent two », « agent 2 », « the project lead », « Dina »: as the French rules read it. */
function who(said: string): string {
  let text = said.trim().replace(/^the\s+/i, '');
  NUMBERS.forEach((word, i) => {
    text = text.replace(new RegExp(`\\bagent ${word}\\b`, 'i'), `agent ${i + 1}`);
  });
  for (const [english, french] of ROLES) {
    const role = new RegExp(`^${english}\\b`, 'i');
    if (role.test(text)) return text.replace(role, french);
  }
  return text;
}

type Rule = [RegExp, (...found: string[]) => string];

const RULES: Rule[] = [
  [/^(?:help|what can (?:you|i) (?:do|say)).*$/, () => 'aide'],
  [/^accept (?:all )?(?:the )?proposals?$/, () => 'accepte les propositions'],
  [
    /^(?:answer|reply) (yes|no) to (.+)$/,
    (a, to) => `réponds ${a.toLowerCase() === 'yes' ? 'oui' : 'non'} à ${who(to)}`,
  ],
  [
    /^(?:create|add|start|launch)(?: me)? (?:an? |the )?(?:new )?(fake )?agent(?: (?:named|called) (\w+))?(?: with (\w+))?(?: (?:named|called) (\w+))?(?: (?:to|for|that will|who will) (.+))?$/,
    (fake, named, ai, called, task) =>
      [
        'crée un agent',
        fake && 'factice',
        (named || called) && `nommé ${named || called}`,
        ai && `avec ${ai}`,
        task && `pour ${task}`,
      ]
        .filter(Boolean)
        .join(' '),
  ],
  [/^open (?:the )?file (.+)$/, (file) => `ouvre le fichier ${file.replace(/\bdot\b/gi, 'point')}`],
  [
    /^open (?:the )?(.+?) file$/,
    (file) => `ouvre le fichier ${file.replace(/\bdot\b/gi, 'point')}`,
  ],
  [
    /^(?:show|open|go to|zoom (?:in )?on)(?: me)? (?:the )?(.+?)(?: (?:node|component))?$/,
    (node) => `montre-moi ${node}`,
  ],
  [/^push\b.*$/, () => 'pousse'],
  [/^merge(?: (.+))?$/, (a) => `fusionne ${who(a)}`],
  [
    /^(?:discard|revert|undo|drop)(?: (?:all )?(?:the )?changes(?: (?:of|from|by))?)?(?: (.+))?$/,
    (a) => `annule les modifications de ${who(a)}`,
  ],
  [/^(?:delete|remove|stop|close|kill)(?: (.+))?$/, (a) => `supprime ${who(a)}`],
  [/^(?:commit|save)(?: (.+))?$/, (a) => `commite ${who(a)}`],
  [
    /^(?:re)?(?:build|compile|run the build(?: again)?|restart the build)(?: (?:again )?(?:of |for )?(.+))?$/,
    (a) => `relance le build de ${who(a)}`,
  ],
  [
    /^(?:where (?:is|are)|how (?:is|are)|what about|status(?: of)?|what is the status(?: of)?|how is it going with)\b ?(.*?)(?: (?:at|doing|going))?$/,
    (a) =>
      /^(?:we|things|it|everything|you)?$/i.test(a) ? 'fais le point' : `où en est ${who(a)}`,
  ],
  [
    /^(?:give me (?:an|the) (?:update|status)|what is going on|sum up|summary)$/,
    () => 'fais le point',
  ],
];

/** « Tell the project lead: … », « ask the tester to … »: the words are kept as they were said. */
const MESSAGE =
  /^\s*(?:tell|ask|write to|reply to|answer)\s+(.+?)\s*(?:[:,]\s*(?:to\s+|that\s+)?|\s+(?:to|that)\s+)(.+)$/i;

/** The French command said by this English sentence, or the sentence as it is. */
export function fromEnglish(sentence: string): string {
  const command = /^\s*command\s*[:,.]?\s*/i.exec(sentence);
  const text = command ? sentence.slice(command[0].length) : sentence;
  const prefix = command ? 'commande : ' : '';
  const plain = text
    .replace(/[’]/g, "'")
    .replace(/\bwhat's\b/gi, 'what is')
    .replace(/\bhow's\b/gi, 'how is')
    .replace(/\bwhere's\b/gi, 'where is')
    .replace(/^\s*(?:please|can you|could you)\s+/i, '')
    .replace(/[\s.!?]+$/, '')
    .replace(/,?\s+please$/i, '')
    .trim();
  if (/^(?:yes|yeah|yep|sure|confirm|go ahead|do it)\b/i.test(plain)) return `${prefix}oui`;
  if (/^(?:no|nope|cancel|stop|never mind|not now)$/i.test(plain)) return `${prefix}non`;
  for (const [pattern, french] of RULES) {
    const found = new RegExp(pattern.source, 'i').exec(plain);
    if (found) return prefix + french(...found.slice(1).map((f) => f ?? '')).trim();
  }
  const message = MESSAGE.exec(text.trim());
  if (message) return `${prefix}dis à ${who(message[1])} : ${message[2]}`;
  return sentence;
}
