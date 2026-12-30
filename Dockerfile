# Linux environment that runs the same checks as the GitHub workflow (.github/workflows/verifications.yml),
# so that they give the same result on Windows, macOS and Linux.
FROM node:22-bookworm

# git: the tests create repositories, branches and worktrees. build-essential and python3: node-pty.
RUN apt-get update \
  && apt-get install -y --no-install-recommends git build-essential python3 \
  && rm -rf /var/lib/apt/lists/*

# The tests commit and merge in the demo project.
RUN git config --global user.name docker \
  && git config --global user.email docker@localhost \
  && git config --global init.defaultBranch main

RUN corepack enable
WORKDIR /app

# Dependencies first, so that a source change does not install them again.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json packages/shared/
COPY packages/server/package.json packages/server/
COPY packages/client/package.json packages/client/
RUN pnpm install --frozen-lockfile

COPY . .
# A Windows checkout may hold CRLF line endings; the repository, and Prettier, expect LF.
RUN find . -type f -not -path '*/node_modules/*' \
    \( -name '.prettierrc' -o -name '*.ts' -o -name '*.tsx' -o -name '*.js' -o -name '*.mjs' -o -name '*.json' \
    -o -name '*.md' -o -name '*.yml' -o -name '*.yaml' -o -name '*.css' -o -name '*.html' \) \
    -exec sed -i 's/\r$//' {} +
# Docker on Windows gives every file of the context the executable bit; a Git checkout does not.
# The tests compare file modes between repositories, so the sources go back to 644.
RUN find . -type f -not -path '*/node_modules/*' -exec chmod 644 {} +

CMD ["sh", "-c", "pnpm format:check && pnpm lint && pnpm typecheck && pnpm test"]
