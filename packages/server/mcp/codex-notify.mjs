#!/usr/bin/env node
// Run by Codex at the end of each turn (`notify` of the profile Polyagent writes, ADR-0068).
// Codex adds a JSON argument: { "type": "agent-turn-complete", "last-assistant-message": … }.
// Posts it to the IDE as the end of the agent's turn; never fails Codex, whatever happens.
const [url, payload] = [process.argv[2], process.argv[process.argv.length - 1]];
try {
  const event = JSON.parse(payload);
  if (url && event?.type === 'agent-turn-complete') {
    await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        hook_event_name: 'TurnEnd',
        last_assistant_message: String(event['last-assistant-message'] ?? ''),
      }),
      signal: AbortSignal.timeout(2000),
    });
  }
} catch {
  // The IDE stopped or the payload changed: the terminal still tells the state.
}
