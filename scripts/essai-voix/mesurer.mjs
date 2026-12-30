// Essai Whisper + Piper/Kokoro avec Speaches (voir README.md). Aucune dépendance : Node 22.
//   node mesurer.mjs                      les modèles par défaut
//   node mesurer.mjs --stt base,small --tts piper-fr_FR-siwis-medium,Kokoro-82M-v1.0-ONNX-int8
// Écrit resultats.md et garde les sons dans sorties/ pour les écouter.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(
  process.argv
    .slice(2)
    .join(' ')
    .split(/--/)
    .filter(Boolean)
    .map((a) => {
      const [k, ...v] = a.trim().split(/\s+/);
      return [k, v.join(' ')];
    }),
);
const BASE = args.url ?? 'http://127.0.0.1:8000';
// Noms courts → identifiants des modèles dans le registre de Speaches.
const STT_IDS = {
  tiny: 'Systran/faster-whisper-tiny',
  base: 'Systran/faster-whisper-base',
  small: 'Systran/faster-whisper-small',
  medium: 'Systran/faster-whisper-medium',
};
const STT = (args.stt ?? 'base,small').split(',').map((n) => STT_IDS[n.trim()] ?? n.trim());
const TTS = (
  args.tts ??
  'piper-fr_FR-siwis-medium,piper-fr_FR-upmc-medium,piper-fr_FR-tom-medium,Kokoro-82M-v1.0-ONNX-int8'
)
  .split(',')
  .map((n) => n.trim())
  .map((n) => (n.includes('/') ? n : `speaches-ai/${n}`));

const out = [];
const say = (line = '') => {
  console.log(line);
  out.push(line);
};
const ms = (n) => `${Math.round(n)} ms`;
const median = (v) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];

async function timed(fn) {
  const t = performance.now();
  const value = await fn();
  return { value, ms: performance.now() - t };
}

async function waitReady() {
  for (let i = 0; i < 40; i++) {
    try {
      if ((await fetch(`${BASE}/health`)).ok) return;
    } catch {
      // not started yet
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error(`Speaches ne répond pas sur ${BASE} : lance « docker compose up -d » ici.`);
}

async function download(id) {
  const { ms: t } = await timed(async () => {
    const res = await fetch(`${BASE}/v1/models/${id}`, { method: 'POST' });
    if (!res.ok) throw new Error(`Téléchargement de ${id} : ${res.status} ${await res.text()}`);
  });
  return t;
}

/** The first voice of this very model (the voices endpoint mixes in those of other models). */
async function firstVoice(id) {
  const res = await fetch(`${BASE}/v1/models/${id}`);
  const voices = (await res.json()).voices ?? [];
  const fr = voices.find((v) => /^ff_|^fm_|fr/i.test(v.id)) ?? voices[0];
  return fr?.id ?? 'default';
}

/** Duration in seconds of a PCM WAV, from its header (the size fields may be a placeholder). */
function wavSeconds(buf) {
  const bytesPerSecond = buf.readUInt32LE(28);
  const dataAt = buf.indexOf('data');
  if (!bytesPerSecond || dataAt < 0) return undefined;
  return (buf.length - (dataAt + 8)) / bytesPerSecond;
}

async function speak(model, voice, input) {
  const { value, ms: t } = await timed(async () => {
    const res = await fetch(`${BASE}/v1/audio/speech`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ model, voice, input, response_format: 'wav' }),
    });
    if (!res.ok) throw new Error(`Voix ${model} : ${res.status} ${await res.text()}`);
    return Buffer.from(await res.arrayBuffer());
  });
  return { wav: value, ms: t, seconds: wavSeconds(value) };
}

async function transcribe(model, file, name) {
  const form = new FormData();
  form.append('file', new Blob([file]), name);
  form.append('model', model);
  form.append('language', 'fr');
  const { value, ms: t } = await timed(async () => {
    const res = await fetch(`${BASE}/v1/audio/transcriptions`, { method: 'POST', body: form });
    if (!res.ok) throw new Error(`Reconnaissance ${model} : ${res.status} ${await res.text()}`);
    return (await res.json()).text.trim();
  });
  return { text: value, ms: t };
}

const words = (s) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

/** Share of the words of `ref` that were not found back, in order (edit distance on words). */
function wordErrorRate(ref, hyp) {
  const a = words(ref);
  const b = words(hyp);
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  return a.length ? d[a.length][b.length] / a.length : 0;
}

const phrases = (await fs.readFile(path.join(dir, 'phrases.txt'), 'utf8'))
  .split(/\r?\n/)
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith('#'));

await waitReady();
say('# Essai Whisper + Piper/Kokoro');
say();
say(`Date : ${new Date().toISOString()} · ${phrases.length} phrases · serveur ${BASE}`);
say();

// ---- Models ----
say('## Téléchargement des modèles');
say();
for (const id of [...STT, ...TTS]) say(`- ${id} : ${ms(await download(id))}`);
say();

// ---- Speaking ----
say('## Parler (synthèse vocale)');
say();
say(
  'Temps pour avoir tout le son. « Temps réel » = durée du son ÷ temps de calcul (au-dessus de 1, ça va plus vite que la parole).',
);
say();
say('| Voix | 1re demande | Médiane suivantes | Durée du son (médiane) | Temps réel |');
say('|---|---|---|---|---|');
const sounds = []; // {tts, phrase, wav}
for (const model of TTS) {
  const voice = await firstVoice(model);
  const times = [];
  const lengths = [];
  let first = 0;
  const folder = path.join(dir, 'sorties', model.split('/').pop());
  await fs.mkdir(folder, { recursive: true });
  for (const [i, phrase] of phrases.entries()) {
    const r = await speak(model, voice, phrase);
    if (i === 0) first = r.ms;
    else times.push(r.ms);
    if (r.seconds) lengths.push(r.seconds);
    await fs.writeFile(path.join(folder, `${String(i + 1).padStart(2, '0')}.wav`), r.wav);
    sounds.push({ tts: model, phrase, wav: r.wav });
  }
  const t = median(times);
  const l = lengths.length ? median(lengths) : undefined;
  const real = l ? `${(l / (t / 1000)).toFixed(1)}×` : '?';
  say(
    `| ${model.split('/').pop()} (${voice}) | ${ms(first)} | ${ms(t)} | ${l ? `${l.toFixed(1)} s` : '?'} | ${real} |`,
  );
}
say();

// ---- Listening ----
say('## Comprendre (reconnaissance vocale)');
say();
say(
  'Les phrases dites par la première voix, relues par Whisper : un test de vitesse et de base, pas de ta vraie voix (voir plus bas pour tes enregistrements). Erreurs = part des mots mal compris.',
);
say();
say('| Modèle | 1re demande | Médiane suivantes | Erreurs de mots (moyenne) |');
say('|---|---|---|---|');
const sample = sounds.filter((s) => s.tts === TTS[0]);
for (const model of STT) {
  const times = [];
  const errors = [];
  let first = 0;
  for (const [i, s] of sample.entries()) {
    const r = await transcribe(model, s.wav, 'phrase.wav');
    if (i === 0) first = r.ms;
    else times.push(r.ms);
    errors.push(wordErrorRate(s.phrase, r.text));
  }
  const avg = errors.reduce((a, b) => a + b, 0) / errors.length;
  say(
    `| ${model.split('/').pop()} | ${ms(first)} | ${ms(median(times))} | ${(avg * 100).toFixed(0)} % |`,
  );
}
say();

// ---- Her own voice ----
const recDir = path.join(dir, 'enregistrements');
const recordings = (await fs.readdir(recDir).catch(() => []))
  .filter((f) => /\.(wav|mp3|m4a|webm|ogg|flac)$/i.test(f))
  .sort();
say('## Ta voix (dossier enregistrements/)');
say();
if (recordings.length === 0) {
  say(
    'Aucun enregistrement. Dépose des fichiers dans `enregistrements/` (voir README.md) et relance.',
  );
} else {
  for (const model of STT) {
    say(`### ${model.split('/').pop()}`);
    say();
    say('| Fichier | Temps | Ce qui a été compris |');
    say('|---|---|---|');
    for (const f of recordings) {
      const r = await transcribe(model, await fs.readFile(path.join(recDir, f)), f);
      say(`| ${f} | ${ms(r.ms)} | ${r.text.replace(/\|/g, '/')} |`);
    }
    say();
  }
}
await fs.writeFile(path.join(dir, 'resultats.md'), `${out.join('\n')}\n`);
console.log('\nRésultats écrits dans resultats.md ; les sons sont dans sorties/ pour les écouter.');
