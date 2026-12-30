import os from 'node:os';
import path from 'node:path';

process.env.CODEX_HOME = path.join(os.tmpdir(), `polyagent-tests-codex-${process.pid}`);
