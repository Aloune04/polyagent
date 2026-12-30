// The French texts the server sends to the page (ADR-0086): its errors, the labels of the
// history, the spoken replies… Each template gives its text with numbered holes: « {1} ».
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const root = path.resolve(import.meta.dirname, '..');
const ts = createRequire(path.join(root, 'packages/client/package.json'))('typescript');
const FRENCH =
  /[àâçèéêëîïôùûœÀÇÈÉÊÔŒ«»’]|(?<![\w-])(?:le|la|les|un|une|des|du|de|et|ou|est|sont|pour|avec|sans|par|sur|dans|aucun|aucune|pas|il|ce|cette)(?![\w-])/i;

/** Calls and fields whose text is written for an AI, a file or the log, never for the page. */
const NOT_SHOWN =
  /^(typeLine|tellDirectorOf|tellDirector|tellRole|onStall|writeFile|appendFile|log|warn|error|commit|commitBaseFile|sendFeedback|usage:|asked:|requestText|reportsTo|firstTask|planStepText|remember|rewriteTask|test|match|replace|includes|startsWith|endsWith|RegExp|page|quotaPauseLine|\w*_LINE|\w*_TASK|\w*_PRACTICE|METIER_\w+|VOCABULARY|handoffText|speaker|stopPrompt|issueBody|portText|prompt|content|task|tracking|criteria|note|read|index|before|line|lines|where|content|tellCoach|rewriteTask|DIRECTION_README|livePage|end|shortCodeForm|deviceName|proposeCutting|who|name)$/;
/** Texts for the agents, or pieces of an identifier, that no rule above sets apart. */
const OTHERS = [
  'Attends tes instructions',
  "L'aperçu de ta branche",
  'ou {}{}/{}/ (dernière version construite)',
  'Écris à la personne en anglais',
  '- Skill **',
  'Indisponibles sur ce PC',
  'IA précédente :',
  '{} « {} »',
  '{} : « {} »',
  'Rattache cet agent',
  ' Cartes à faire',
  '{} ne t’a pas rendu compte',
  '[Chef de projet',
  'Critères d’acceptation vérifiés',
  '- Équipe :',
  '- Statut :',
  '- Détail :',
  'name = ',
  'de l equipe ',
];

/** Files that only write documents or instructions. */
const NOT_SHOWN_FILES = new Set([
  'documentation.ts',
  'guide.ts',
  'index.ts',
  'ports.ts',
  'voice-english.ts',
]);
/** A text naming a tool of the agents (`publier_plan`) is for them. */
const FOR_AGENTS = /\b[a-z]+_[a-z_]+\b|\bton chef\b|\btes consignes\b|\bcompte rendu\b.*\btu\b/;

function literal(node) {
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isParenthesizedExpression(node)) return literal(node.expression);
  if (ts.isTemplateExpression(node)) {
    return node.head.text + node.templateSpans.map((s) => `{}${s.literal.text}`).join('');
  }
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const [a, b] = [literal(node.left), literal(node.right)];
    return a === undefined && b === undefined ? undefined : `${a ?? '{}'}${b ?? '{}'}`;
  }
  return undefined;
}

/** What holds the text: the call, the field, the variable or the function returning it. */
function holders(node) {
  const names = [];
  for (let p = node.parent; p; p = p.parent) {
    if (ts.isCallExpression(p) || ts.isNewExpression(p)) {
      names.push(p.expression.getText().split('.').pop());
    } else if (ts.isPropertyAssignment(p)) names.push(`${p.name.getText()}:`);
    else if (ts.isVariableDeclaration(p)) names.push(p.name.getText());
    if (ts.isFunctionLike(p) || ts.isClassLike(p)) {
      if (p.name) names.push(p.name.getText());
      if (p.name || ts.isClassLike(p)) break;
    }
  }
  return names;
}

export function serverTexts() {
  const folder = path.join(root, 'packages/server/src');
  const found = [];
  for (const name of fs.readdirSync(folder).filter((f) => f.endsWith('.ts'))) {
    if (NOT_SHOWN_FILES.has(name)) continue;
    const code = fs.readFileSync(path.join(folder, name), 'utf8');
    const source = ts.createSourceFile(name, code, ts.ScriptTarget.Latest, true);
    const lines = code.split('\n');
    const visit = (node) => {
      if (ts.isImportDeclaration(node) || ts.isTypeNode(node)) return;
      if (ts.isParenthesizedExpression(node)) return visit(node.expression);
      const text = literal(node);
      if (text !== undefined) {
        const line = source.getLineAndCharacterOfPosition(node.getStart()).line;
        const ignored = [lines[line], lines[line - 1] ?? ''].some((l) => l.includes('i18n-ignore'));
        const word = /^[\w./:#?=&%*@{}-]*$/.test(text) && !/[àâçèéêëîïôùûœ]/i.test(text);
        if (
          FRENCH.test(text) &&
          !FOR_AGENTS.test(text) &&
          !text.includes('\n') &&
          !word &&
          !OTHERS.some((o) => text.startsWith(o)) &&
          !/^(du|de|de la) $/.test(text) &&
          text !== '« {} »' &&
          !ignored &&
          !text.trimStart().startsWith('[Polyagent') &&
          !holders(node).some((h) => NOT_SHOWN.test(h))
        ) {
          let n = 0;
          found.push({
            file: name,
            line: line + 1,
            holder: holders(node)[0],
            text: text.replace(/\{\}/g, () => `{${++n}}`),
          });
        }
      }
      // The holes may hold texts too: `${n} erreur${n > 1 ? 's' : ''}`.
      const inside = (n) => {
        if (ts.isTemplateExpression(n)) n.templateSpans.forEach((s) => visit(s.expression));
        else if (ts.isBinaryExpression(n) && literal(n) !== undefined)
          [n.left, n.right].forEach(inside);
        else if (ts.isParenthesizedExpression(n)) inside(n.expression);
        else if (!ts.isStringLiteralLike(n)) visit(n);
      };
      if (text !== undefined) inside(node);
      else ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return found;
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const seen = new Set();
  let last;
  for (const t of serverTexts()) {
    if (seen.has(t.text)) continue;
    seen.add(t.text);
    if (t.file !== last) console.log(`## ${(last = t.file)}`);
    console.log(`${t.holder}\t${JSON.stringify(t.text)}`);
  }
}
