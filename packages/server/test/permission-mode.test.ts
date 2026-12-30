import { describe, expect, it } from 'vitest';
import { shownPermissionMode, withPermissionMode } from '../src/permission-mode.js';

describe('permission mode kept across a relaunch', () => {
  it('reads the mode the status bar shows last', () => {
    expect(shownPermissionMode('> \n  ⏵⏵ accept edits on (shift+tab to cycle)')).toBe(
      'acceptEdits',
    );
    expect(shownPermissionMode('⏵⏵ accept edits on … ⏵⏵ auto mode on (shift+tab)')).toBe('auto');
    expect(shownPermissionMode('⏵⏵ auto mode on … ? for shortcuts')).toBe('manual');
    // Seen in Claude Code 2.1.339.
    expect(shownPermissionMode('⏵⏵ auto mode on … ⏸ manual mode on')).toBe('manual');
    // Plan mode is never kept, and a screen without status bar says nothing.
    expect(shownPermissionMode('⏸ plan mode on (shift+tab to cycle)')).toBeUndefined();
    expect(shownPermissionMode('Bonjour')).toBeUndefined();
  });

  it('writes it in the command, once', () => {
    const command = 'claude --model opus';
    const auto = withPermissionMode(command, 'auto');
    expect(auto).toBe('claude --model opus --permission-mode auto');
    expect(withPermissionMode(auto, 'acceptEdits')).toBe(
      'claude --model opus --permission-mode acceptEdits',
    );
    expect(withPermissionMode(auto, 'manual')).toBe(command);
  });
});
