// Background music played by the agents at work (ADR-0083): each one is an instrument, and the
// lines of code it writes are its score. Everything is made by the browser, no sound file.

import { useSyncExternalStore } from 'react';
import type { AgentInfo, ProjectScore } from '@multi-ide/shared';
import { api } from './api';
import { arrange, barSeconds, type ReplayBar, VOICES } from './replay';
import { awaitsWakeWord, hearsItself, hearsWords } from './speech';

const STORAGE_KEY = 'polyagent:musique';
const VOLUME_KEY = 'polyagent:musique-volume';
/** Middle of the slider: the levels below, as they are. */
const USUAL_VOLUME = 50;
/** How often the work of the agents is read again. */
const READ_MS = 8000;
const TICK_MS = 400;
/** Bars written ahead: a hidden page runs its timers once a second only. */
const AHEAD_S = 2.5;
/** A slow waltz: three beats of four steps. */
const STEPS = 12;
/** What one listens to: the project played again, the factory of the welcome screen. */
const VOLUME = 0.26;
/** The music of the agents at work: in the background, one works or speaks over it. */
const BACKGROUND = 0.15;
/** While someone speaks. */
const QUIET = 0.02;
/** While the microphone waits for « Dis Polyagent »: louder, the music covers the voice. */
const UNDER_VOICE = 0.05;

// ---- The score ----

/** A note of a bar: step (0 to 11), length in steps, MIDI pitch, strength (0 to 1). */
export interface Note {
  step: number;
  length: number;
  pitch: number;
  strength: number;
}

/** A chord: its bass, then the notes that sound well over it, in D major. */
type Chord = [bass: number, ...tones: number[]];

/**
 * The two pieces the harmony comes from, both long in the public domain and known to be soothing:
 * the two swaying chords of Satie's first Gymnopédie, then the descent of Pachelbel's Canon.
 * Pitches are MIDI classes; no melody is taken from them.
 */
const GYMNOPEDIE: Chord[] = [
  [7, 11, 2, 6],
  [2, 9, 1, 6],
];
const CANON: Chord[] = [
  [2, 6, 9, 2],
  [9, 1, 4, 9],
  [11, 2, 6, 11],
  [6, 9, 1, 6],
  [7, 11, 2, 7],
  [2, 6, 9, 2],
  [7, 11, 2, 7],
  [9, 1, 4, 9],
];
/** Sixteen bars of one, sixteen of the other. */
const chordOf = (bar: number): Chord =>
  Math.floor(bar / 16) % 2 === 0 ? GYMNOPEDIE[bar % 2] : CANON[bar % CANON.length];

function hash(text: string): number {
  let h = 7;
  for (const c of text) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

/** The notes of a chord within an instrument's range, from low to high. */
function tonesWithin(chord: Chord, low: number, high: number): number[] {
  const tones: number[] = [];
  for (let pitch = low; pitch <= high; pitch++) {
    if (chord.slice(1).includes(pitch % 12)) tones.push(pitch);
  }
  return tones;
}

/**
 * A line of code as a bar of music: a word is a note, placed where it stands in the line, as long
 * as the word. Its letters choose among the notes nearest to the one before, so that the tune
 * walks and never jumps; an indented line starts higher.
 */
export function lineToBar(
  line: string,
  bar: number,
  range: { low: number; high: number },
  from?: number,
): Note[] {
  const text = line.trimEnd();
  const code = text.trimStart();
  const tones = tonesWithin(chordOf(bar), range.low, range.high);
  const middle = (range.low + range.high) / 2 + (text.length - code.length >= 4 ? 3 : 0);
  let last = from ?? middle;
  const notes: Note[] = [];
  for (const word of code.matchAll(/[\p{L}\p{N}_]+/gu)) {
    const place = Math.floor((word.index / Math.max(code.length, 24)) * STEPS);
    // On the half beats, three notes a bar at most: air between them.
    const step = place - (place % 2);
    const before = notes.at(-1);
    if (notes.length === 3 || (before && step - before.step < 4)) continue;
    const near = [...tones].sort((a, b) => Math.abs(a - last) - Math.abs(b - last)).slice(0, 3);
    last = near[hash(word[0]) % near.length];
    notes.push({
      step,
      length: Math.min(STEPS - step, Math.max(4, word[0].length)),
      pitch: last,
      strength: step === 0 ? 0.75 : 0.55,
    });
  }
  return notes;
}

/** The lines a diff adds, without those of files no agent writes by hand. */
export function addedLines(diff: string): string[] {
  const lines: string[] = [];
  let skipped = false;
  for (const line of diff.split('\n')) {
    if (line.startsWith('diff --git')) skipped = /lock|\.svg|\.min\./.test(line);
    else if (!skipped && /^\+(?!\+\+)/.test(line) && /[\p{L}\p{N}]/u.test(line)) {
      lines.push(line.slice(1, 160));
    }
  }
  return lines;
}

// ---- The orchestra ----

interface Instrument {
  name: string;
  /** Its range, in MIDI notes: never shrill. */
  low: number;
  high: number;
  /** Above this frequency its sound is rounded off. */
  soft: number;
  /** Strength of each harmonic. */
  harmonics: number[];
  attack: number;
  /** Seconds to die away once struck (plucked), or once released (held). */
  release: number;
  held: boolean;
  gain: number;
  /** Left (-1) to right (1). */
  pan: number;
}

const PIANO: Instrument = {
  name: 'piano',
  low: 62,
  high: 78,
  soft: 1500,
  harmonics: [1, 0.32, 0.12, 0.05, 0.02],
  attack: 0.015,
  release: 2.6,
  held: false,
  gain: 0.42,
  pan: -0.15,
};
const HARP: Instrument = {
  name: 'harpe',
  low: 57,
  high: 76,
  soft: 1600,
  harmonics: [1, 0.24, 0.08, 0.02],
  attack: 0.01,
  release: 2,
  held: false,
  gain: 0.36,
  pan: -0.5,
};
const HORN: Instrument = {
  name: 'cor',
  low: 50,
  high: 64,
  soft: 800,
  harmonics: [1, 0.4, 0.14, 0.04],
  attack: 0.2,
  release: 0.9,
  held: true,
  gain: 0.2,
  pan: -0.25,
};

const ORCHESTRA: Instrument[] = [
  PIANO,
  {
    name: 'violoncelle',
    low: 45,
    high: 60,
    soft: 900,
    harmonics: [1, 0.45, 0.25, 0.12, 0.06],
    attack: 0.28,
    release: 0.9,
    held: true,
    gain: 0.24,
    pan: 0.4,
  },
  {
    // i18n-ignore : key of the instrument, translated where it is shown (MusicButton)
    name: 'flûte',
    low: 67,
    high: 79,
    soft: 1700,
    harmonics: [1, 0.1, 0.03],
    attack: 0.16,
    release: 0.6,
    held: true,
    gain: 0.16,
    pan: 0.2,
  },
  HARP,
  {
    name: 'violon',
    low: 62,
    high: 76,
    soft: 1400,
    harmonics: [1, 0.38, 0.2, 0.1, 0.05],
    attack: 0.26,
    release: 0.8,
    held: true,
    gain: 0.13,
    pan: -0.4,
  },
  {
    name: 'clarinette',
    low: 57,
    high: 72,
    soft: 1200,
    harmonics: [1, 0.03, 0.28, 0.02, 0.08],
    attack: 0.14,
    release: 0.6,
    held: true,
    gain: 0.15,
    pan: 0.05,
  },
  {
    // i18n-ignore : key of the instrument, translated where it is shown (MusicButton)
    name: 'célesta',
    low: 69,
    high: 81,
    soft: 2000,
    harmonics: [1, 0.02, 0.01, 0.1],
    attack: 0.01,
    release: 2.2,
    held: false,
    gain: 0.17,
    pan: 0.5,
  },
  HORN,
];

const frequency = (pitch: number) => 440 * 2 ** ((pitch - 69) / 12);

/** The sound of the hall, and the place where every instrument is heard. */
class Hall {
  readonly out: GainNode;
  private readonly echo: ConvolverNode;
  private readonly waves = new Map<string, PeriodicWave>();

  constructor(readonly context: BaseAudioContext) {
    this.out = context.createGain();
    const limiter = context.createDynamicsCompressor();
    this.out.connect(limiter).connect(context.destination);
    this.echo = context.createConvolver();
    const length = Math.floor(context.sampleRate * 3.5);
    const sound = context.createBuffer(2, length, context.sampleRate);
    for (let side = 0; side < 2; side++) {
      const data = sound.getChannelData(side);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
    }
    this.echo.buffer = sound;
    const wet = context.createGain();
    wet.gain.value = 0.55;
    this.echo.connect(wet).connect(this.out);
  }

  play(who: Instrument, pitch: number, at: number, seconds: number, strength: number): void {
    const { context } = this;
    let wave = this.waves.get(who.name);
    if (!wave) {
      const imag = new Float32Array([0, ...who.harmonics]);
      wave = context.createPeriodicWave(new Float32Array(imag.length), imag);
      this.waves.set(who.name, wave);
    }
    const voice = context.createOscillator();
    voice.setPeriodicWave(wave);
    voice.frequency.value = frequency(pitch);
    const shape = context.createGain();
    const level = who.gain * strength;
    const hold = who.held ? Math.max(who.attack, seconds) : who.attack;
    const end = at + hold + who.release;
    shape.gain.setValueAtTime(0, at);
    shape.gain.linearRampToValueAtTime(level, at + who.attack);
    if (who.held) shape.gain.setValueAtTime(level, at + hold);
    shape.gain.setTargetAtTime(0, at + hold, who.release / 4);
    const round = context.createBiquadFilter();
    round.type = 'lowpass';
    round.frequency.value = who.soft;
    round.Q.value = 0.3;
    const place = context.createStereoPanner();
    place.pan.value = who.pan;
    voice.connect(round).connect(shape).connect(place);
    place.connect(this.out);
    place.connect(this.echo);
    if (who.held) {
      // A light vibrato, as the breath or the bow gives.
      const hand = context.createOscillator();
      const width = context.createGain();
      hand.frequency.value = 4.5;
      width.gain.value = frequency(pitch) * 0.002;
      hand.connect(width).connect(voice.frequency);
      hand.start(at);
      hand.stop(end);
    }
    voice.start(at);
    voice.stop(end);
  }
}

// ---- The players: the agents at work ----

export interface Player {
  key: string;
  name: string;
  instrument: string;
}

interface Musician extends Player {
  sound: Instrument;
  /** Lines written since the last reading, played first; then the ones before, softly. */
  fresh: string[];
  known: string[];
  next: number;
  /** Its last note: the tune goes on from there. */
  last?: number;
  /** End of the last build heard, and how it ended. */
  builtAt?: number;
}

/** The music of a project played again (ADR-0088). */
export interface ReplayState {
  status: 'loading' | 'empty' | 'error' | 'playing' | 'paused';
  project: string;
  error?: string;
  /** Bar heard now, out of how many, and when its work was done. */
  bar: number;
  bars: number;
  at: number;
  players: { name: string; role?: string; instrument: string }[];
}

interface MusicState {
  on: boolean;
  /** Place of the slider, 0 (silent) to 100. */
  volume: number;
  players: Player[];
  replay?: ReplayState;
}

let state: MusicState = { on: false, volume: savedVolume(), players: [] };
const watchers = new Set<() => void>();
const musicians = new Map<string, Musician>();
/** Builds to announce at the next bar: true when green. */
const builds: boolean[] = [];

let hall: Hall | undefined;
let context: AudioContext | undefined;
let timers: ReturnType<typeof setInterval>[] = [];
let bar = 0;
let nextBarAt = 0;

/** The replay under way: it takes the place of the live music. */
let replayed:
  | {
      score: ProjectScore;
      bars: ReplayBar[];
      musicians: Pick<Musician, 'sound' | 'last'>[];
      /** When each bar written so far is heard. */
      times: number[];
    }
  | undefined;
/** Number of the last replay asked for: an answer to an older one is dropped. */
let asked = 0;

function savedVolume(): number {
  try {
    const saved = localStorage.getItem(VOLUME_KEY);
    const volume = saved === null ? NaN : Number(saved);
    if (volume >= 0 && volume <= 100) return volume;
  } catch {
    // Storage unavailable: the usual volume.
  }
  return USUAL_VOLUME;
}

function tell(change: Partial<MusicState>): void {
  state = { ...state, ...change };
  watchers.forEach((w) => w());
}

/** An instrument nobody plays yet, else the one the agent's name gives. */
function choose(key: string): Instrument {
  const taken = new Set([...musicians.values()].map((m) => m.instrument));
  return ORCHESTRA.find((i) => !taken.has(i.name)) ?? ORCHESTRA[hash(key) % ORCHESTRA.length];
}

function listenTo(key: string, agent: AgentInfo, lines: string[]): void {
  let m = musicians.get(key);
  if (!m) {
    const sound = choose(key);
    m = { key, name: agent.name, instrument: sound.name, sound, fresh: [], known: [], next: 0 };
    m.builtAt = agent.build.finishedAt;
    musicians.set(key, m);
  }
  // An agent that writes no code (a chef) plays what it is doing.
  const score = lines.length > 0 ? lines : [agent.doing ?? agent.task ?? agent.name];
  const before = new Set(m.known);
  const written = score.filter((line) => !before.has(line));
  m.fresh = [...m.fresh, ...written].slice(-24);
  m.known = score.slice(-200);
  const { finishedAt, status, skipped } = agent.build;
  if (finishedAt && finishedAt !== m.builtAt && !skipped) {
    m.builtAt = finishedAt;
    if (status === 'success' || status === 'failed') builds.push(status === 'success');
  }
}

let reading = false;

/** Reads what the agents of every open project are writing. */
async function read(): Promise<void> {
  if (reading) return;
  reading = true;
  try {
    const present = new Set<string>();
    for (const project of await api.openProjects()) {
      if (project.working === 0) continue;
      for (const agent of await api.agentsOf(project.id)) {
        if (agent.activity.state !== 'working') continue;
        const key = `${project.id}/${agent.id}`;
        const { diff } = await api.diffOf(project.id, agent.id).catch(() => ({ diff: '' }));
        if (!state.on || replayed) return;
        present.add(key);
        listenTo(key, agent, addedLines(diff));
      }
    }
    for (const key of musicians.keys()) if (!present.has(key)) musicians.delete(key);
    if (replayed) return;
    tell({
      players: [...musicians.values()].map(({ key, name, instrument }) => ({
        key,
        name,
        instrument,
      })),
    });
  } catch {
    // The server restarts: the next reading will tell.
  } finally {
    reading = false;
  }
}

interface Part {
  who: Pick<Musician, 'sound' | 'last'>;
  line: string;
  /** Heard for the first time: played louder. */
  fresh: boolean;
}

/** Writes one bar of the agents at work; returns how long it lasts. */
function playBar(at: number): number {
  const all = [...musicians.values()];
  // More agents at work, a slightly livelier waltz.
  const seconds = barSeconds(all.length);
  if (all.length === 0) return seconds;
  const start = all.length > VOICES ? bar % all.length : 0;
  const heard = [...all.slice(start), ...all.slice(0, start)].slice(0, VOICES);
  const parts = heard.map((who): Part => {
    const fresh = who.fresh.shift();
    const line = fresh ?? who.known[who.next++ % Math.max(1, who.known.length)] ?? who.name;
    return { who, line, fresh: fresh !== undefined };
  });
  playParts(parts, at, seconds, builds.shift());
  return seconds;
}

/** Writes the next bar of the replay; returns how long it lasts. */
function playReplayBar({
  score,
  bars,
  musicians: all,
  times,
}: NonNullable<typeof replayed>): number {
  const seconds = barSeconds(score.players.length);
  const next = bars[times.length];
  if (!next) return seconds;
  const parts = next.parts.map(({ who, line, fresh }) => ({ who: all[who], line, fresh }));
  playParts(parts, nextBarAt, seconds, next.green);
  times.push(nextBarAt);
  return seconds;
}

/** Writes one bar of music at a given time, with the end of a build if there is one. */
function playParts(parts: Part[], at: number, seconds: number, green?: boolean): void {
  if (!hall) return;
  const step = seconds / STEPS;
  for (const { who, line, fresh } of parts) {
    for (const note of lineToBar(line, bar, who.sound, who.last)) {
      who.last = note.pitch;
      const strength = note.strength * (fresh ? 1 : 0.65);
      hall.play(who.sound, note.pitch, at + note.step * step, note.length * step, strength);
    }
  }
  // Under them, as in the Gymnopédie: the bass on the first beat, the chord on the second.
  const [bass, ...tones] = chordOf(bar);
  const pad = { ...PIANO, soft: 700, pan: 0 };
  hall.play({ ...pad, release: 3.4 }, 38 + ((bass - 2 + 12) % 12), at, step, 0.6);
  for (const tone of new Set(tones)) {
    hall.play(pad, 50 + ((tone - 2 + 12) % 12), at + 4 * step, step, 0.24);
  }
  // A green build: the harp climbs, softly. A red one: a low horn.
  if (green) {
    const climb = tonesWithin(chordOf(bar), HARP.low, HARP.high).slice(0, 5);
    climb.forEach((pitch, i) => hall!.play(HARP, pitch, at + i * 2 * step, step, 0.6));
  } else if (green === false) {
    hall.play(HORN, 38 + ((bass - 2 + 12) % 12), at, step * STEPS, 0.7);
  }
  bar++;
}

/** The page speaks, or listens to the person. */
const someoneSpeaks = () =>
  hearsItself() ||
  hearsWords() ||
  document.querySelector('.voice-mic.listening, .voice-bubble.listening') !== null;

/** Brings the hall to its level: the one of the moment, turned up or down by the slider. */
function setLevel(seconds: number): void {
  if (!context || !hall) return;
  // The ear hears a curve, not a line: about three times the usual level at the top.
  const turned = (state.volume / USUAL_VOLUME) ** 1.5;
  // Lower while someone speaks: the microphone must hear the person, not the orchestra. The
  // slider turns these levels down, never up.
  const level = someoneSpeaks()
    ? QUIET * Math.min(1, turned)
    : awaitsWakeWord()
      ? UNDER_VOICE * Math.min(1, turned)
      : (replayed ? VOLUME : BACKGROUND) * turned;
  hall.out.gain.setTargetAtTime(level, context.currentTime, seconds);
}

function tick(): void {
  if (!context || !hall) return;
  setLevel(0.3);
  if (context.state !== 'running') return;
  if (nextBarAt < context.currentTime) nextBarAt = context.currentTime + 0.1;
  while (nextBarAt < context.currentTime + AHEAD_S) {
    nextBarAt += replayed ? playReplayBar(replayed) : playBar(nextBarAt);
  }
  if (replayed) followReplay(replayed, context.currentTime);
}

/** Shows the bar heard now, and gives the live music back after the last one. */
function followReplay(
  { score, bars, musicians: all, times }: NonNullable<typeof replayed>,
  now: number,
): void {
  const last = times[bars.length - 1];
  // The last notes die away.
  if (last !== undefined && now > last + barSeconds(score.players.length) + 2) return stopReplay();
  const index = times.filter((time) => time <= now).length - 1;
  if (index < 0 || !state.replay || index === state.replay.bar) return;
  tell({ replay: { ...state.replay, ...shown(score, bars, all, index) } });
}

function shown(
  score: ProjectScore,
  bars: ReplayBar[],
  all: Pick<Musician, 'sound'>[],
  index: number,
): Pick<ReplayState, 'bar' | 'at' | 'players'> {
  const { at, parts } = bars[index];
  const players = parts.map(({ who }) => ({
    ...score.players[who],
    instrument: all[who].sound.name,
  }));
  return { bar: index, at, players };
}

/** The browser lets a page play only once the person has touched it. */
const wakeUp = () => {
  if (state.replay?.status !== 'paused') void context?.resume();
};

/** Opens the hall: from now on, `tick` writes the music. */
function open(): void {
  context = new AudioContext();
  hall = new Hall(context);
  hall.out.gain.value = 0;
  nextBarAt = 0;
  bar = 0;
  wakeUp();
  window.addEventListener('pointerdown', wakeUp);
  window.addEventListener('keydown', wakeUp);
  timers = [setInterval(tick, TICK_MS)];
}

function start(): void {
  open();
  timers.push(setInterval(() => void read(), READ_MS));
  void read();
}

function stop(): void {
  timers.forEach(clearInterval);
  window.removeEventListener('pointerdown', wakeUp);
  window.removeEventListener('keydown', wakeUp);
  const ending = context;
  hall?.out.gain.setTargetAtTime(0, ending?.currentTime ?? 0, 0.15);
  setTimeout(() => void ending?.close(), 800);
  context = undefined;
  hall = undefined;
  musicians.clear();
  builds.length = 0;
}

export function setMusic(on: boolean): void {
  if (on === state.on) return;
  try {
    localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off');
  } catch {
    // Storage unavailable: the choice just won't persist.
  }
  asked++;
  replayed = undefined;
  tell({ on, players: [], replay: undefined });
  stop();
  if (on) start();
}

/** Turns the music up or down (0 to 100), heard at once and kept for the next time. */
export function setVolume(volume: number): void {
  try {
    localStorage.setItem(VOLUME_KEY, String(volume));
  } catch {
    // Storage unavailable: the choice just won't persist.
  }
  tell({ volume });
  setLevel(0.05);
}

/** Plays the music of the project shown again, from its beginning (ADR-0088). */
export async function startReplay(project: string): Promise<void> {
  const mine = ++asked;
  const replay: ReplayState = {
    status: 'loading',
    project,
    bar: 0,
    bars: 0,
    at: 0,
    players: [],
  };
  tell({ replay });
  try {
    const score = await api.projectScore();
    if (mine !== asked) return;
    const bars = arrange(score);
    if (bars.length === 0) return tell({ replay: { ...replay, status: 'empty' } });
    stop();
    const all = score.players.map((_, i) => ({ sound: ORCHESTRA[i % ORCHESTRA.length] }));
    replayed = { score, bars, musicians: all, times: [] };
    tell({
      players: [],
      replay: { ...replay, status: 'playing', bars: bars.length, ...shown(score, bars, all, 0) },
    });
    open();
  } catch (err) {
    if (mine !== asked) return;
    const error = err instanceof Error ? err.message : String(err);
    tell({ replay: { ...replay, status: 'error', error } });
  }
}

/** Pauses the replay, or goes on. */
export function pauseReplay(): void {
  if (!replayed || !state.replay) return;
  const paused = state.replay.status !== 'paused';
  tell({ replay: { ...state.replay, status: paused ? 'paused' : 'playing' } });
  if (paused) void context?.suspend();
  else wakeUp();
}

/** Ends the replay; the live music comes back if it was on. */
export function stopReplay(): void {
  asked++;
  const played = replayed;
  replayed = undefined;
  tell({ replay: undefined });
  if (!played) return;
  stop();
  if (state.on) start();
}

/** Brings back the music left on the last time. */
export function restoreMusic(): void {
  try {
    if (localStorage.getItem(STORAGE_KEY) === 'on') setMusic(true);
  } catch {
    // Storage unavailable: no music.
  }
}

export function useMusic(): MusicState {
  return useSyncExternalStore(
    (watch) => {
      watchers.add(watch);
      return () => watchers.delete(watch);
    },
    () => state,
  );
}

// ---- The factory of the welcome screen (ADR-0094) ----

/** What the factory plays while it works. */
export interface FactoryBand {
  /** A window lights up (0 to 3): its instrument plays a note. */
  light(pane: number): void;
  /** A project comes out: the harp climbs. */
  deliver(): void;
  /** The sand is dug, from the left (0) to the right (1): low to high notes. */
  sand(where: number): void;
  close(): void;
}

/** One instrument per window: piano, harp, cello, celesta. */
const BAND = [ORCHESTRA[0], ORCHESTRA[3], ORCHESTRA[1], ORCHESTRA[6]];
/** Seconds between two notes of the sand, at least. */
const SAND_S = 0.14;

/** Opens the band of the factory; asked by a click, as browsers require. */
export function openBand(): FactoryBand {
  const context = new AudioContext();
  const hall = new Hall(context);
  hall.out.gain.value = 0;
  hall.out.gain.setTargetAtTime(VOLUME, context.currentTime, 0.4);
  void context.resume();
  let notes = 0;
  let sandAt = 0;
  // Four windows on each chord.
  const chord = () => chordOf(Math.floor(notes / BAND.length));
  return {
    light(pane) {
      const who = BAND[pane % BAND.length];
      const at = context.currentTime + 0.02;
      const tones = tonesWithin(chord(), who.low, who.high);
      const pitch = tones[(notes * 2 + pane) % tones.length];
      if (notes % BAND.length === 0) {
        const bass = 38 + ((chord()[0] - 2 + 12) % 12);
        hall.play({ ...PIANO, soft: 700, pan: 0, release: 3.4 }, bass, at, 0.3, 0.6);
      }
      hall.play(who, pitch, at, 0.7, 0.6);
      notes++;
    },
    deliver() {
      const climb = tonesWithin(chord(), HARP.low, HARP.high).slice(0, 5);
      climb.forEach((pitch, i) =>
        hall.play(HARP, pitch, context.currentTime + 0.02 + i * 0.16, 0.2, 0.7),
      );
    },
    sand(where) {
      if (context.currentTime < sandAt) return;
      sandAt = context.currentTime + SAND_S;
      const tones = tonesWithin(chord(), HARP.low, BAND[3].high);
      const pitch = tones[Math.min(tones.length - 1, Math.floor(where * tones.length))];
      hall.play({ ...BAND[3], pan: where * 1.6 - 0.8 }, pitch, sandAt - SAND_S + 0.01, 0.1, 0.5);
    },
    close() {
      hall.out.gain.setTargetAtTime(0, context.currentTime, 0.15);
      setTimeout(() => void context.close(), 800);
    },
  };
}
