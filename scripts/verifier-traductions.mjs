// Checks the English version of the interface (ADR-0084): every text given to t() or rich() has
// its English, with the same {holes}, and no French text is left outside them.
//   node scripts/verifier-traductions.mjs [part of a file name…]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { serverTexts } from './textes-serveur.mjs';

const root = path.resolve(import.meta.dirname, '../packages/client');
const ts = createRequire(path.join(root, 'package.json'))('typescript');
const src = path.join(root, 'src');
const only = process.argv.slice(2);
const parse = (file) =>
  ts.createSourceFile(
    file,
    fs.readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
const problems = [];
const report = (file, node, what) => {
  const { line } = node.getSourceFile().getLineAndCharacterOfPosition(node.getStart());
  problems.push(`${path.relative(src, file).replaceAll('\\', '/')}:${line + 1} ${what}`);
};
const holes = (text) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort().join(' ');

// The dictionaries.
const english = new Map();
const folder = path.join(src, 'i18n/en');
for (const name of fs.readdirSync(folder)) {
  const file = path.join(folder, name);
  const visit = (node) => {
    if (ts.isPropertyAssignment(node) && ts.isStringLiteralLike(node.initializer)) {
      const key = node.name.text;
      const value = node.initializer.text;
      if (english.has(key) && english.get(key) !== value) {
        report(file, node, `deux traductions pour « ${key} »`);
      }
      if (holes(key) !== holes(value)) report(file, node, `trous différents : « ${key} »`);
      english.set(key, value);
    }
    ts.forEachChild(node, visit);
  };
  visit(parse(file));
}

// Written with an accent, « » or a French word: a text for the person, not code.
const FRENCH =
  /[àâçèéêëîïôùûœÀÇÈÉÊÔŒ«»’]|(?<![\w-])(?:le|la|les|un|une|des|du|de|et|ou|est|sont|pour|avec|sans|par|sur|dans|aucun|aucune|agents?|projets?|fermer|annuler|ouvrir|ajouter|supprimer|enregistrer|valider|refuser|cartes?|fichiers?|nouveau|nouvelle|tous|toutes|oui|non|modifier|lancer|relancer|envoyer|retirer|choisir|copier|terminal|aide|voix|attend|travaille)(?![\w-])/i;
/** A lone lowercase word is an identifier (`'agent'`), unless it is shown in the page. */
const identifier = (text) => /^[\w./:#?=&%*-]+$/.test(text) && !/[àâçèéêëîïôùûœ]/i.test(text);

const files = fs
  .readdirSync(src, { recursive: true })
  .map((f) => path.join(src, f))
  .filter((f) => /\.tsx?$/.test(f) && !f.includes(`${path.sep}i18n${path.sep}`))
  .filter((f) => !f.endsWith(`i18n.tsx`))
  .filter((f) => only.length === 0 || only.some((o) => f.replaceAll('\\', '/').includes(o)));
const used = new Set();
for (const file of files) {
  const source = parse(file);
  const ignored = (node) => {
    const start = source.getLineAndCharacterOfPosition(node.getStart()).line;
    const lines = source.text.split('\n');
    return [lines[start], lines[start - 1] ?? ''].some((l) => l.includes('i18n-ignore'));
  };
  const visit = (node) => {
    if (ts.isImportDeclaration(node) || ts.isTypeNode(node)) return;
    if (ts.isCallExpression(node) && ['t', 'rich'].includes(node.expression.getText())) {
      const texts = [];
      const collect = (n) => {
        if (ts.isStringLiteralLike(n)) texts.push(n);
        else if (ts.isConditionalExpression(n)) [n.whenTrue, n.whenFalse].forEach(collect);
        else if (ts.isParenthesizedExpression(n)) collect(n.expression);
        else if (ts.isTemplateExpression(n))
          report(file, n, 't() avec un gabarit : utiliser {trous}');
      };
      if (node.arguments[0]) collect(node.arguments[0]);
      for (const n of texts) {
        used.add(n.text);
        if (!english.has(n.text)) report(file, n, `sans anglais : « ${n.text} »`);
      }
      node.arguments.slice(1).forEach(visit);
      return;
    }
    let text;
    if (ts.isJsxText(node)) text = node.text.trim();
    else if (ts.isStringLiteralLike(node)) {
      if (!identifier(node.text) || ts.isJsxExpression(node.parent)) text = node.text;
      const named = ts.isJsxAttribute(node.parent) && node.parent.name.getText();
      if (named && !/^(aria-label|title|placeholder|label|alt|detail|hint)$/.test(named)) {
        text = undefined;
      }
    } else if (ts.isTemplateExpression(node) && !/^\/[\w/?=&-]*$/.test(node.head.text)) {
      // Not an address of the API (`/agents/${id}/diff`).
      text = [node.head, ...node.templateSpans.map((s) => s.literal)]
        .map((p) => p.text)
        .join(' … ');
    }
    if (text && FRENCH.test(text) && !ignored(node)) {
      report(file, node, `texte français : « ${text.replace(/\s+/g, ' ').slice(0, 90)} »`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}
if (only.length === 0) {
  // The texts of the server (ADR-0086): each has its English, none is left without its French.
  const server = new Map();
  const texts = path.join(src, 'i18n/en-serveur');
  for (const name of fs.readdirSync(texts)) {
    const visit = (node) => {
      if (ts.isPropertyAssignment(node) && ts.isStringLiteralLike(node.initializer)) {
        server.set(node.name.text, { value: node.initializer.text, name });
      }
      ts.forEachChild(node, visit);
    };
    visit(parse(path.join(texts, name)));
  }
  const said = serverTexts();
  for (const { file, line, text } of said) {
    if (!server.has(text)) problems.push(`serveur ${file}:${line} sans anglais : « ${text} »`);
  }
  const known = new Set(said.map((s) => s.text));
  for (const [key, { value, name }] of server) {
    if (name === 'messages.ts' && !known.has(key)) {
      problems.push(`i18n/en-serveur : texte que le serveur ne dit plus « ${key.slice(0, 80)} »`);
    }
    // A plural (« {2} » = « s ») may be dropped, never invented.
    const extra = (value.match(/\{\d+\}/g) ?? []).filter((h) => !key.includes(h));
    if (extra.length > 0) problems.push(`i18n/en-serveur : trou inconnu ${extra} : « ${key} »`);
  }
  for (const key of english.keys()) {
    // Texts given through a variable (`t(label)`) are found as plain strings elsewhere.
    if (!used.has(key)) {
      const quoted = files.some((f) => fs.readFileSync(f, 'utf8').includes(key));
      if (!quoted) problems.push(`i18n/en : traduction inutilisée « ${key.slice(0, 80)} »`);
    }
  }
}
console.log(problems.join('\n') || 'Traductions complètes.');
if (problems.length > 0) console.log(`\n${problems.length} à corriger.`);
process.exit(problems.length > 0 ? 1 : 0);
