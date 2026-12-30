import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';

type KeyringEntry = {
  getPassword(): string | null | undefined;
  setPassword(value: string): void;
  deletePassword(): boolean;
};

/**
 * The keychain library, loaded when first used: a system without its native part (an unusual
 * Linux, a container) still starts, with the secrets in the file.
 */
function keyringEntry(): (new (service: string, account: string) => KeyringEntry) | undefined {
  try {
    const require = createRequire(import.meta.url);
    return (require('@napi-rs/keyring') as { Entry: new (s: string, a: string) => KeyringEntry })
      .Entry;
  } catch {
    return undefined;
  }
}

/**
 * Where the tokens and keys of the settings are kept (ADR-0055): the system's keychain when it
 * has one (Windows Credential Manager, macOS Keychain, Secret Service on a Linux desktop), else
 * nothing and they stay in the settings file, readable by its owner only.
 */
export interface SecretStore {
  /** Whether the keychain answers here (not in Docker or on a Linux without a desktop). */
  available(): boolean;
  get(name: string): string | undefined;
  /** Saves a secret; `undefined` removes it. */
  set(name: string, value: string | undefined): void;
}

const SERVICE = 'Polyagent';

/**
 * The system's keychain, one entry per secret. The entry names carry a fingerprint of the data
 * folder: two Polyagent installs (or the demo and the tests) never share their tokens.
 */
export function keychain(dataDir: string): SecretStore {
  const folder = createHash('sha256').update(path.resolve(dataDir)).digest('hex').slice(0, 12);
  const Entry = keyringEntry();
  const entry = (name: string) => {
    if (!Entry) throw new Error('Trousseau indisponible');
    return new Entry(SERVICE, `${name}@${folder}`);
  };
  let works: boolean | undefined;
  return {
    available() {
      if (works === undefined) {
        try {
          entry('essai').getPassword();
          works = true;
        } catch {
          works = false;
        }
      }
      return works;
    },
    get(name) {
      return entry(name).getPassword() ?? undefined;
    },
    set(name, value) {
      if (value) entry(name).setPassword(value);
      else entry(name).deletePassword();
    },
  };
}

/** A keychain in memory, for the tests. */
export function memorySecrets(): SecretStore & { values: Map<string, string> } {
  const values = new Map<string, string>();
  return {
    values,
    available: () => true,
    get: (name) => values.get(name),
    set(name, value) {
      if (value) values.set(name, value);
      else values.delete(name);
    },
  };
}
