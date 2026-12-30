import { WS_TERMINAL_PATH, type ClientMessage, type ServerMessage } from '@multi-ide/shared';
import { t } from './i18n';

export type TerminalState = Extract<ServerMessage, { type: 'state' }>;

export type SocketStatus = 'connecting' | 'connected' | 'exited' | 'error';

export interface TerminalSocketHandlers {
  /** The terminal as it stands, before any output. */
  onState: (state: TerminalState) => void;
  /** The terminal has another size, asked by this page or by another one. */
  onSize: (cols: number, rows: number) => void;
  onOutput: (data: string) => void;
  onStatus: (status: SocketStatus, detail?: string) => void;
}

/** Thin wrapper around the WebSocket that carries one terminal's I/O. */
export class TerminalSocket {
  private readonly ws: WebSocket;
  private exited = false;

  constructor(id: string, handlers: TerminalSocketHandlers) {
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    this.ws = new WebSocket(`${protocol}//${location.host}${WS_TERMINAL_PATH}/${id}`);
    handlers.onStatus('connecting');

    this.ws.onopen = () => handlers.onStatus('connected');
    this.ws.onmessage = (event) => {
      const msg = JSON.parse(event.data as string) as ServerMessage;
      if (msg.type === 'state') handlers.onState(msg);
      else if (msg.type === 'size') handlers.onSize(msg.cols, msg.rows);
      else if (msg.type === 'output') handlers.onOutput(msg.data);
      else if (msg.type === 'exit') {
        this.exited = true;
        handlers.onStatus('exited', `code ${msg.code}`);
      } else if (msg.type === 'error') handlers.onStatus('error', msg.message);
    };
    this.ws.onerror = () => handlers.onStatus('error', t('Connexion perdue'));
    this.ws.onclose = () => {
      if (!this.exited) handlers.onStatus('error', t('Connexion fermée'));
    };
  }

  /** False when the connection is not open: nothing was sent. */
  send(msg: ClientMessage): boolean {
    if (this.ws.readyState !== WebSocket.OPEN || this.exited) return false;
    this.ws.send(JSON.stringify(msg));
    return true;
  }

  close(): void {
    this.ws.onclose = null;
    this.ws.onerror = null;
    this.ws.close();
  }
}
