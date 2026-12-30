/**
 * The permission mode the person picked in an agent's Claude Code (Shift+Tab: accept edits,
 * auto), read from its status bar and kept in the agent's command: a relaunch (`claude
 * --continue`, after a restart or a sleep) would else start again in the manual mode.
 */

/** The modes kept across a relaunch; `manual` is Claude Code's own default, said by no option. */
export type PermissionMode = 'acceptEdits' | 'auto' | 'manual';

/** What the status bar shows for each mode (« ⏵⏵ accept edits on », « ? for shortcuts »). */
const SHOWN: [string, PermissionMode][] = [
  ['accept edits on', 'acceptEdits'],
  ['auto mode on', 'auto'],
  // Claude Code 2.1 says « ⏸ manual mode on »; older ones only « ? for shortcuts ».
  ['manual mode on', 'manual'],
  ['? for shortcuts', 'manual'],
];

/**
 * The mode the status bar shows last in this output (plain text), if it shows one. The plan
 * mode is never kept: it is a moment of the work, not a way of working.
 */
export function shownPermissionMode(text: string): PermissionMode | undefined {
  const lower = text.toLowerCase();
  let best: { at: number; mode: PermissionMode } | undefined;
  for (const [marker, mode] of SHOWN) {
    const at = lower.lastIndexOf(marker);
    if (at >= 0 && (!best || at > best.at)) best = { at, mode };
  }
  return best?.mode;
}

/** The command of Claude Code started in this mode (`--permission-mode`), none for manual. */
export function withPermissionMode(command: string, mode: PermissionMode): string {
  const bare = command.replace(/\s--permission-mode\s+\S+/g, '');
  return mode === 'manual' ? bare : `${bare} --permission-mode ${mode}`;
}
