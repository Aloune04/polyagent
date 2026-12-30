/**
 * Client of Jira (ADR-0051), Cloud and Server / Data Center behind one interface. Cloud takes an
 * e-mail and an API token (Basic) and speaks REST v3, whose rich text is ADF; Server and Data
 * Center take a personal access token (Bearer), or a user name and its password, and speak REST
 * v2, whose rich text is wiki markup. Which one is read from `/rest/api/2/serverInfo`. Text comes
 * out as Markdown.
 */

export type JiraKind = 'cloud' | 'server';

export interface JiraAccess {
  /** Address of the site, e.g. `https://acme.atlassian.net`. */
  site: string;
  /** E-mail (Cloud) or user name (Server with a password); none for a personal access token. */
  user?: string;
  token: string;
}

export interface JiraProject {
  key: string;
  name: string;
}

/** A project to create (ADR-0057). */
export interface NewJiraProject {
  key: string;
  name: string;
  template: 'scrum' | 'kanban';
}

/** A ticket to create in `project`, or the fields to change of ticket `key`. */
export interface JiraIssueInput {
  project: string;
  key?: string;
  title?: string;
  /** In Markdown. */
  description?: string;
  criteria?: string[];
  priority?: string;
  labels?: string[];
}

/** A sprint to create on the Scrum board of `project`, with its tickets. */
export interface NewJiraSprint {
  project: string;
  name: string;
  goal?: string;
  /** `YYYY-MM-DD`. */
  start?: string;
  end?: string;
  issues: string[];
}

/** Category of a Jira status, the same on every workflow. */
export type StatusCategory = 'new' | 'indeterminate' | 'done';

export interface JiraIssue {
  key: string;
  title: string;
  /** In Markdown. */
  description: string;
  status: string;
  category: StatusCategory;
  priority?: string;
  labels: string[];
  url: string;
  /** The extra fields asked for (a custom field of criteria), in Markdown. */
  extra: Record<string, string>;
}

/** A refusal or a failure of Jira, with a message for the person. */
export class JiraError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const FIELDS = ['summary', 'description', 'status', 'priority', 'labels'];
/** Tickets read at most for one project. */
const ISSUE_LIMIT = 500;
const TIMEOUT_MS = 20_000;

type Fetch = typeof fetch;

export class JiraClient {
  private kind?: JiraKind;
  readonly site: string;

  constructor(
    private readonly access: JiraAccess,
    private readonly fetchImpl: Fetch = fetch,
  ) {
    this.site = normalizeSite(access.site);
  }

  /** Cloud or Server / Data Center, asked once. */
  async detect(): Promise<JiraKind> {
    if (this.kind) return this.kind;
    const info = await this.request<{ deploymentType?: string }>('GET', '/rest/api/2/serverInfo');
    this.kind = info.deploymentType === 'Cloud' ? 'cloud' : 'server';
    return this.kind;
  }

  /** Who the token belongs to: proves that the access works. */
  async myself(): Promise<string> {
    const me = await this.request<{ displayName?: string; emailAddress?: string; name?: string }>(
      'GET',
      `${await this.api()}/myself`,
    );
    return me.displayName || me.emailAddress || me.name || 'compte inconnu';
  }

  async projects(): Promise<JiraProject[]> {
    if ((await this.detect()) === 'cloud') {
      const page = await this.request<{ values?: JiraProject[] }>(
        'GET',
        '/rest/api/3/project/search?maxResults=100&orderBy=name',
      );
      return (page.values ?? []).map(({ key, name }) => ({ key, name }));
    }
    const list = await this.request<JiraProject[]>('GET', '/rest/api/2/project');
    return list.map(({ key, name }) => ({ key, name }));
  }

  /** The tickets of a project, newest first, at most `ISSUE_LIMIT`. */
  async issues(projectKey: string, extraFields: string[] = []): Promise<JiraIssue[]> {
    for (const field of extraFields) {
      if (!/^[\w.-]{1,80}$/.test(field)) throw new JiraError(400, `Champ Jira invalide : ${field}`);
    }
    const fields = [...FIELDS, ...extraFields];
    if (!/^[A-Z][A-Z0-9_]{0,49}$/i.test(projectKey)) {
      throw new JiraError(400, `Clé de projet Jira invalide : ${projectKey}`);
    }
    const jql = `project = "${projectKey}" ORDER BY created DESC`;
    const raw: RawIssue[] = [];
    if ((await this.detect()) === 'cloud') {
      let nextPageToken: string | undefined;
      do {
        const page = await this.request<{ issues?: RawIssue[]; nextPageToken?: string }>(
          'POST',
          '/rest/api/3/search/jql',
          { jql, fields, maxResults: 100, ...(nextPageToken ? { nextPageToken } : {}) },
        );
        raw.push(...(page.issues ?? []));
        nextPageToken = page.nextPageToken;
      } while (nextPageToken && raw.length < ISSUE_LIMIT);
    } else {
      let startAt = 0;
      for (;;) {
        const page = await this.request<{ issues?: RawIssue[]; total?: number }>(
          'POST',
          '/rest/api/2/search',
          { jql, fields, startAt, maxResults: 100 },
        );
        const issues = page.issues ?? [];
        raw.push(...issues);
        startAt += issues.length;
        if (issues.length === 0 || startAt >= (page.total ?? 0) || raw.length >= ISSUE_LIMIT) break;
      }
    }
    return raw.slice(0, ISSUE_LIMIT).map((issue) => this.issue(issue, extraFields));
  }

  private issue(raw: RawIssue, extraFields: string[]): JiraIssue {
    const f = raw.fields ?? {};
    const description = f.description;
    return {
      key: raw.key,
      title: f.summary ?? raw.key,
      description:
        typeof description === 'string'
          ? wikiToMarkdown(description)
          : description
            ? adfToMarkdown(description)
            : '',
      status: f.status?.name ?? '',
      category: categoryOf(f.status?.statusCategory?.key),
      priority: f.priority?.name,
      labels: Array.isArray(f.labels) ? f.labels : [],
      url: `${this.site}/browse/${raw.key}`,
      extra: Object.fromEntries(
        extraFields.map((field) => [field, richText((f as Record<string, unknown>)[field])]),
      ),
    };
  }

  /**
   * Moves a ticket to a status of the given category, by the first transition its workflow
   * offers towards it. False when the workflow has none from where the ticket is.
   */
  async transitionTo(key: string, category: StatusCategory): Promise<boolean> {
    checkKey(key);
    const api = await this.api();
    const { transitions = [] } = await this.request<{
      transitions?: { id: string; to?: { statusCategory?: { key?: string } } }[];
    }>('GET', `${api}/issue/${key}/transitions`);
    const transition = transitions.find((t) => t.to?.statusCategory?.key === category);
    if (!transition) return false;
    await this.request('POST', `${api}/issue/${key}/transitions`, {
      transition: { id: transition.id },
    });
    return true;
  }

  /** Adds a comment written in Markdown: ADF on Cloud, wiki markup on Server. */
  async comment(key: string, markdown: string): Promise<void> {
    checkKey(key);
    const cloud = (await this.detect()) === 'cloud';
    await this.request('POST', `${await this.api()}/issue/${key}/comment`, {
      body: cloud ? markdownToAdf(markdown) : markdownToWiki(markdown),
    });
  }

  /**
   * Creates a project (ADR-0057), led by the account of the token: Scrum or Kanban, the simple
   * templates of Jira Software. Needs the right to administer Jira.
   */
  async createProject(input: NewJiraProject): Promise<JiraProject> {
    checkProjectKey(input.key);
    const api = await this.api();
    const me = await this.request<{ accountId?: string; name?: string; key?: string }>(
      'GET',
      `${api}/myself`,
    );
    const cloud = (await this.detect()) === 'cloud';
    const created = await this.request<{ key?: string }>('POST', `${api}/project`, {
      key: input.key.toUpperCase(),
      name: input.name,
      projectTypeKey: 'software',
      projectTemplateKey: `com.pyxis.greenhopper.jira:gh-simplified-${input.template === 'kanban' ? 'kanban' : 'scrum'}-classic`,
      ...(cloud ? { leadAccountId: me.accountId } : { lead: me.name ?? me.key }),
    });
    return { key: created.key ?? input.key.toUpperCase(), name: input.name };
  }

  /**
   * Creates a ticket, or changes the given fields of one (`key`). The criteria go into the
   * description, under « Critères d'acceptation », where Polyagent reads them back.
   */
  async saveIssue(input: JiraIssueInput): Promise<string> {
    const api = await this.api();
    const cloud = (await this.detect()) === 'cloud';
    const text = (markdown: string) => (cloud ? markdownToAdf(markdown) : markdownToWiki(markdown));
    const fields: Record<string, unknown> = {};
    if (input.title !== undefined) fields.summary = input.title;
    if (input.description !== undefined || input.criteria !== undefined) {
      fields.description = text(issueBody(input.description ?? '', input.criteria ?? []));
    }
    if (input.priority) fields.priority = { name: input.priority };
    if (input.labels) fields.labels = input.labels;
    if (input.key) {
      checkKey(input.key);
      await this.request('PUT', `${api}/issue/${input.key}`, { fields });
      return input.key.toUpperCase();
    }
    checkProjectKey(input.project);
    const project = await this.request<{
      issueTypes?: { id: string; name: string; subtask?: boolean }[];
    }>('GET', `${api}/project/${input.project}`);
    const types = (project.issueTypes ?? []).filter((t) => !t.subtask);
    const type =
      types.find((t) => /story|récit|histoire/i.test(t.name)) ??
      types.find((t) => /task|tâche/i.test(t.name)) ??
      types[0];
    if (!type) throw new JiraError(409, `Le projet ${input.project} n’a pas de type de ticket`);
    const created = await this.request<{ key: string }>('POST', `${api}/issue`, {
      fields: { ...fields, project: { key: input.project }, issuetype: { id: type.id } },
    });
    return created.key;
  }

  /**
   * Creates a sprint on the Scrum board of a project and puts tickets in it. A Kanban board has
   * no sprints: refused with a clear message.
   */
  async createSprint(input: NewJiraSprint): Promise<{ id: number; name: string }> {
    checkProjectKey(input.project);
    for (const key of input.issues) checkKey(key);
    const boards = await this.request<{ values?: { id: number; type?: string }[] }>(
      'GET',
      `/rest/agile/1.0/board?projectKeyOrId=${encodeURIComponent(input.project)}`,
    );
    const board = (boards.values ?? []).find((b) => b.type === 'scrum');
    if (!board) {
      throw new JiraError(
        409,
        `Le projet ${input.project} n’a pas de tableau Scrum : pas de sprint`,
      );
    }
    const sprint = await this.request<{ id: number; name: string }>(
      'POST',
      '/rest/agile/1.0/sprint',
      {
        name: input.name,
        originBoardId: board.id,
        ...(input.goal ? { goal: input.goal } : {}),
        ...(input.start ? { startDate: `${input.start}T09:00:00.000Z` } : {}),
        ...(input.end ? { endDate: `${input.end}T18:00:00.000Z` } : {}),
      },
    );
    if (input.issues.length > 0) {
      await this.request('POST', `/rest/agile/1.0/sprint/${sprint.id}/issue`, {
        issues: input.issues.map((k) => k.toUpperCase()),
      });
    }
    return { id: sprint.id, name: sprint.name ?? input.name };
  }

  private async api(): Promise<string> {
    return (await this.detect()) === 'cloud' ? '/rest/api/3' : '/rest/api/2';
  }

  private headers(): Record<string, string> {
    const { user, token } = this.access;
    const authorization = user
      ? `Basic ${Buffer.from(`${user}:${token}`).toString('base64')}`
      : `Bearer ${token}`;
    return { Authorization: authorization, Accept: 'application/json' };
  }

  /** One request; a 429 waits for `Retry-After` (30 s at most) and tries once more. */
  private async request<T>(
    method: string,
    route: string,
    body?: unknown,
    retried = false,
  ): Promise<T> {
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.site}${route}`, {
        method,
        headers: {
          ...this.headers(),
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      throw new JiraError(502, `Jira ne répond pas (${this.site}) : ${(err as Error).message}`);
    }
    if (res.status === 429 && !retried) {
      const wait = Math.min(Number(res.headers.get('retry-after')) || 5, 30);
      await new Promise((r) => setTimeout(r, wait * 1000));
      return this.request<T>(method, route, body, true);
    }
    if (res.status === 401 || res.status === 403) {
      throw new JiraError(
        res.status,
        'Jira refuse l’accès : vérifiez le jeton (et l’e-mail pour Jira Cloud)',
      );
    }
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new JiraError(res.status, `Jira a répondu ${res.status} : ${detail.slice(0, 300)}`);
    }
    // A change (PUT of a ticket, tickets put in a sprint) answers 204, without a body.
    const raw = await res.text();
    return (raw ? JSON.parse(raw) : undefined) as T;
  }
}

interface RawIssue {
  key: string;
  fields?: {
    summary?: string;
    description?: string | AdfNode | null;
    status?: { name?: string; statusCategory?: { key?: string } };
    priority?: { name?: string };
    labels?: string[];
  };
}

/** A field of any kind as Markdown: ADF, wiki text, a list, or a value with a `value`. */
function richText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return wikiToMarkdown(value);
  if (Array.isArray(value)) return value.map((v) => `- ${richText(v)}`).join('\n');
  if (typeof value === 'object') {
    const node = value as { type?: string; value?: unknown; name?: unknown };
    if (node.type === 'doc') return adfToMarkdown(node as AdfNode);
    if (node.value !== undefined) return richText(node.value);
    if (node.name !== undefined) return richText(node.name);
  }
  return String(value);
}

/** `https://acme.atlassian.net/` → `https://acme.atlassian.net`; refuses what is not http(s). */
export function normalizeSite(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new JiraError(400, 'Adresse du site Jira invalide : https://votre-site.atlassian.net');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new JiraError(400, 'Adresse du site Jira invalide : http ou https');
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

function categoryOf(key: string | undefined): StatusCategory {
  return key === 'done' ? 'done' : key === 'indeterminate' ? 'indeterminate' : 'new';
}

/** A node of the Atlassian Document Format (Jira Cloud's rich text). */
export interface AdfNode {
  type: string;
  text?: string;
  content?: AdfNode[];
  attrs?: Record<string, unknown>;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
}

/** ADF to Markdown: paragraphs, headings, lists, code, quotes, links; the rest as plain text. */
export function adfToMarkdown(doc: AdfNode): string {
  return blocks(doc.content ?? [], '').trim();
}

function blocks(nodes: AdfNode[], indent: string): string {
  return nodes.map((node) => block(node, indent)).join('');
}

function block(node: AdfNode, indent: string): string {
  switch (node.type) {
    case 'paragraph':
      return `${indent}${inline(node.content ?? [])}\n\n`;
    case 'heading': {
      const level = Math.min(Math.max(Number(node.attrs?.level) || 1, 1), 6);
      return `${'#'.repeat(level)} ${inline(node.content ?? [])}\n\n`;
    }
    case 'bulletList':
    case 'orderedList':
      return (
        (node.content ?? [])
          .map((item, i) => {
            const mark = node.type === 'bulletList' ? '-' : `${i + 1}.`;
            const inner = blocks(item.content ?? [], `${indent}  `).trim();
            return `${indent}${mark} ${inner.replace(/^\s+/, '')}`;
          })
          .join('\n') + '\n\n'
      );
    case 'codeBlock': {
      const language = typeof node.attrs?.language === 'string' ? node.attrs.language : '';
      return `\`\`\`${language}\n${inline(node.content ?? [])}\n\`\`\`\n\n`;
    }
    case 'blockquote':
      return (
        blocks(node.content ?? [], '')
          .trim()
          .split('\n')
          .map((line) => `> ${line}`)
          .join('\n') + '\n\n'
      );
    case 'rule':
      return '---\n\n';
    default:
      return node.content ? blocks(node.content, indent) : `${inline([node])}\n\n`;
  }
}

function inline(nodes: AdfNode[]): string {
  return nodes
    .map((node) => {
      if (node.type === 'hardBreak') return '\n';
      if (node.type === 'mention') return String(node.attrs?.text ?? '@');
      if (node.type === 'emoji') return String(node.attrs?.text ?? node.attrs?.shortName ?? '');
      if (node.type === 'inlineCard') return String(node.attrs?.url ?? '');
      if (node.type !== 'text') return inline(node.content ?? []);
      let text = node.text ?? '';
      for (const mark of node.marks ?? []) {
        if (mark.type === 'strong') text = `**${text}**`;
        else if (mark.type === 'em') text = `*${text}*`;
        else if (mark.type === 'code') text = `\`${text}\``;
        else if (mark.type === 'strike') text = `~~${text}~~`;
        else if (mark.type === 'link') text = `[${text}](${String(mark.attrs?.href ?? '')})`;
      }
      return text;
    })
    .join('');
}

function checkKey(key: string): void {
  if (!/^[A-Z][A-Z0-9_]{0,49}-\d{1,9}$/i.test(key)) {
    throw new JiraError(400, `Clé de ticket Jira invalide : ${key}`);
  }
}

function checkProjectKey(key: string): void {
  if (!/^[A-Z][A-Z0-9_]{0,9}$/i.test(key)) {
    throw new JiraError(400, `Clé de projet Jira invalide : ${key}`);
  }
}

/** The description of a ticket, its criteria under the line Polyagent reads back (`criteriaSection`). */
export function issueBody(description: string, criteria: string[]): string {
  const list = criteria.map((c) => c.trim()).filter(Boolean);
  const head = description.trim();
  if (list.length === 0) return head;
  return `${head ? `${head}\n\n` : ''}Critères d'acceptation :\n\n${list.map((c) => `- ${c}`).join('\n')}`;
}

/** Markdown to ADF, for the comments Polyagent writes: paragraphs and bullet lists. */
export function markdownToAdf(markdown: string): AdfNode {
  const content: AdfNode[] = [];
  let list: AdfNode | undefined;
  for (const raw of markdown.split('\n')) {
    const line = raw.trim();
    const item = line.match(/^[-*]\s+(.*)$/);
    if (item) {
      list ??= { type: 'bulletList', content: [] };
      list.content!.push({
        type: 'listItem',
        content: [{ type: 'paragraph', content: [{ type: 'text', text: item[1] }] }],
      });
      continue;
    }
    if (list) {
      content.push(list);
      list = undefined;
    }
    if (line) content.push({ type: 'paragraph', content: [{ type: 'text', text: line }] });
  }
  if (list) content.push(list);
  return { type: 'doc', attrs: { version: 1 }, content } as AdfNode;
}

/** Markdown to wiki markup, for the comments Polyagent writes on Server. */
export function markdownToWiki(markdown: string): string {
  return markdown.replace(/^\s*[-*]\s+/gm, '* ');
}

/** Jira wiki markup (Server / Data Center) to Markdown, for the common forms. */
export function wikiToMarkdown(wiki: string): string {
  const lines: string[] = [];
  let inCode = false;
  for (const raw of wiki.replace(/\r\n/g, '\n').split('\n')) {
    const code = raw.match(/^\s*\{(code|noformat)(?::([\w+-]+))?[^}]*\}\s*$/);
    if (code) {
      lines.push(inCode ? '```' : `\`\`\`${code[2] ?? ''}`);
      inCode = !inCode;
      continue;
    }
    if (inCode) {
      lines.push(raw);
      continue;
    }
    let line = raw;
    const heading = line.match(/^h([1-6])\.\s+(.*)$/);
    if (heading) line = `${'#'.repeat(Number(heading[1]))} ${heading[2]}`;
    const bullet = line.match(/^(\*+|#+|-)\s+(.*)$/);
    if (bullet && !heading) {
      const depth = bullet[1] === '-' ? 1 : bullet[1].length;
      const mark = bullet[1].startsWith('#') ? '1.' : '-';
      line = `${'  '.repeat(depth - 1)}${mark} ${bullet[2]}`;
    }
    if (/^bq\.\s+/.test(line)) line = line.replace(/^bq\.\s+/, '> ');
    lines.push(inlineWiki(line));
  }
  if (inCode) lines.push('```');
  return lines.join('\n').trim();
}

function inlineWiki(line: string): string {
  return line
    .replace(/\{\{([^}]+)\}\}/g, '`$1`')
    .replace(/\[([^|\]]+)\|([^\]]+)\]/g, '[$1]($2)')
    .replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s.,;:!?)]|$)/g, '$1**$2**')
    .replace(/(^|[\s(])_([^_\s][^_]*?)_(?=[\s.,;:!?)]|$)/g, '$1*$2*')
    .replace(/(^|[\s(])-([^-\s][^-]*?)-(?=[\s.,;:!?)]|$)/g, '$1~~$2~~');
}
