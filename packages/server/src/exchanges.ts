import fs from 'node:fs/promises';
import { claudeConversations, codexSessions } from './resume.js';
import type { EngineId } from '@multi-ide/shared';

/** Read from the end of a conversation: some weigh tens of megabytes. */
const TAIL_BYTES = 4 * 1024 * 1024;
/** Of a long message, its start (the subject) and its end (often the question) are kept. */
const MESSAGE_START = 400;
const MESSAGE_END = 500;
const EXCHANGES_LIMIT = 8000;

interface Message {
  at?: string;
  from: 'user' | 'assistant';
  text: string;
}

/**
 * The last messages between an agent's AI and those who write to it, for the AI that takes over
 * (ADR-0068): an AI out of quota writes no handoff, and what the person had decided with it was
 * lost. Only what was said, never the results of the tools. Quoted line by line, so that a heading
 * in a message is not taken for one of the agent file. Empty when nothing can be read.
 */
export async function lastExchanges(
  engine: EngineId | undefined,
  cwd: string,
  homes: { claude: string; codex: string },
): Promise<string> {
  const files =
    engine === 'claude'
      ? await claudeConversations(cwd, homes.claude)
      : engine === 'codex'
        ? await codexSessions(cwd, homes.codex)
        : [];
  const file = await newest(files);
  if (!file) return '';
  const read = engine === 'claude' ? claudeMessage : codexMessage;
  const messages: Message[] = [];
  for (const line of (await tail(file)).split('\n')) {
    let message: Message | undefined;
    try {
      message = read(JSON.parse(line) as Entry);
    } catch {
      continue; // cut by the tail, or being written
    }
    // Written by the program itself (<environment_context>, <system-reminder>…), not said.
    if (message?.text && !/^<[a-z][\w-]*>/.test(message.text)) messages.push(message);
  }
  const kept: string[] = [];
  let length = 0;
  for (const message of messages.reverse()) {
    const text = quoted(message);
    if (length + text.length > EXCHANGES_LIMIT) break;
    length += text.length;
    kept.unshift(text);
  }
  return kept.join('\n\n');
}

function quoted({ at, from, text }: Message): string {
  const short =
    text.length > MESSAGE_START + MESSAGE_END
      ? `${text.slice(0, MESSAGE_START)} […] ${text.slice(-MESSAGE_END)}`
      : text;
  const when = at ? ` (${at.slice(0, 16).replace('T', ' ')} UTC)` : '';
  const who = from === 'user' ? 'Reçu' : 'Réponse de l’IA';
  return `**${who}**${when} :\n${short
    .split('\n')
    .map((line) => `> ${line}`.trimEnd())
    .join('\n')}`;
}

interface Block {
  type?: string;
  text?: string;
}

/** A line of a conversation, of Claude Code or Codex. */
interface Entry {
  type?: string;
  timestamp?: string;
  isMeta?: boolean;
  isSidechain?: boolean;
  isApiErrorMessage?: boolean;
  message?: { content?: string | Block[] };
  payload?: { type?: string; role?: string; phase?: string; content?: Block[] };
}

function claudeMessage(entry: Entry): Message | undefined {
  if (entry.type !== 'user' && entry.type !== 'assistant') return undefined;
  // Sub-agents, notes of the program, « limit reached »: not the conversation.
  if (entry.isMeta || entry.isSidechain || entry.isApiErrorMessage) return undefined;
  return { at: entry.timestamp, from: entry.type, text: textOf(entry.message?.content) };
}

function codexMessage({ type, timestamp, payload }: Entry): Message | undefined {
  if (type !== 'response_item' || payload?.type !== 'message') return undefined;
  if (payload.role !== 'user' && payload.role !== 'assistant') return undefined;
  // What it says while it works: its final answer sums it up.
  if (payload.phase === 'commentary') return undefined;
  return { at: timestamp, from: payload.role, text: textOf(payload.content) };
}

function textOf(content: string | Block[] | undefined): string {
  if (typeof content === 'string') return content.trim();
  return (content ?? [])
    .map((block) => (block.type === 'tool_result' ? '' : (block.text ?? '')))
    .filter(Boolean)
    .join('\n')
    .trim();
}

/** The conversation written last: a resumed one keeps its old name. */
async function newest(files: string[]): Promise<string | undefined> {
  const dated = await Promise.all(
    files.map(async (file) => ({
      file,
      at: await fs.stat(file).then(
        (s) => s.mtimeMs,
        () => 0,
      ),
    })),
  );
  return dated.sort((a, b) => b.at - a.at)[0]?.file;
}

async function tail(file: string): Promise<string> {
  const handle = await fs.open(file, 'r');
  try {
    const { size } = await handle.stat();
    const length = Math.min(size, TAIL_BYTES);
    const buffer = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buffer, 0, length, size - length);
    return buffer.toString('utf8', 0, bytesRead);
  } finally {
    await handle.close();
  }
}
