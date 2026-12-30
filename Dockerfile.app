# Polyagent as an application: the server and the page built once, in a Linux image.
# The AI (Claude Code) comes with the image; the key or the account is the customer's.
# Java 21 and Maven 3.9 for projects with a Java backend: copied from the official image, the
# Debian package is Maven 3.8. Docker is not in the image: no socket is given to the AI.
FROM maven:3.9-eclipse-temurin-21 AS java

# Built apart: the compilers node-pty needs stay out of the image that runs.
FROM node:22-trixie-slim AS build
RUN apt-get update \
  && apt-get install -y --no-install-recommends build-essential python3 \
  && rm -rf /var/lib/apt/lists/*
RUN corepack enable
WORKDIR /app

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json packages/shared/
COPY packages/server/package.json packages/server/
COPY packages/client/package.json packages/client/
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm build

FROM node:22-trixie-slim

# git: worktrees, branches and remotes (https). procps: the server lists the processes of the agents.
# Security fixes published since the base image are taken too.
RUN apt-get update \
  && apt-get upgrade -y \
  && apt-get install -y --no-install-recommends ca-certificates curl git procps \
  && rm -rf /var/lib/apt/lists/*

COPY --from=java /opt/java/openjdk /opt/java/openjdk
COPY --from=java /usr/share/maven /usr/share/maven
ENV JAVA_HOME=/opt/java/openjdk MAVEN_HOME=/usr/share/maven
ENV PATH=$JAVA_HOME/bin:$MAVEN_HOME/bin:$PATH

# Nothing updates the AI by itself in a container: the version is the one of the image.
# npm too: the one of the base image lags behind its own security fixes.
RUN npm install -g npm@latest @anthropic-ai/claude-code && npm cache clean --force
ENV DISABLE_AUTOUPDATER=1

# The folder of the customer's projects belongs to another user than the container's.
RUN git config --system safe.directory '*' \
  && git config --system init.defaultBranch main
# Commits of the agents; the customer can set their own with these variables.
ENV GIT_AUTHOR_NAME=Polyagent GIT_AUTHOR_EMAIL=polyagent@localhost \
  GIT_COMMITTER_NAME=Polyagent GIT_COMMITTER_EMAIL=polyagent@localhost

RUN corepack enable && mkdir -p /app /data /workspace && chown node:node /app /data /workspace
USER node
WORKDIR /app

COPY --from=build --chown=node:node /app /app
# pnpm in the image: nothing to download at the first start.
RUN pnpm --version

# A user id other than 1000 (`user:` in the compose) has no home in the image: without HOME the
# server stops at start, writing `/.claude.json`.
ENV HOME=/home/node
ENV HOST=0.0.0.0 PORT=4000 \
  MULTI_IDE_DATA=/data MULTI_IDE_FOLDER=/workspace \
  MULTI_IDE_CLIENT_DIR=/app/packages/client/dist \
  MULTI_IDE_APPAIRAGE=demarrage
VOLUME ["/data", "/workspace", "/home/node"]
EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s \
  CMD node -e "fetch('http://127.0.0.1:4000/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"

CMD ["sh", "-c", "node docker/preparer-ia.mjs /data && exec pnpm start"]
