import { Fragment, type ReactNode } from 'react';

interface Props {
  text: string;
  /** Path of the file shown, to resolve its relative links. */
  path: string;
  /** A link to another file of the repository: opened in the explorer. */
  onOpen: (file: string) => void;
}

/**
 * A Markdown file (ADR, README) laid out (ADR-0047). Built as React elements, never as HTML: a
 * file of the repository cannot run a script in the page. The common forms only: titles, lists,
 * quotes, code, tables, links, bold and italics.
 */
export function Markdown({ text, path, onOpen }: Props) {
  return <div className="markdown">{blocks(text.replace(/\r\n?/g, '\n'), path, onOpen)}</div>;
}

/** A link relative to the file, as a path from the repository's root; undefined when outside. */
export function resolveLink(from: string, href: string): string | undefined {
  const target = href.split('#')[0].split('?')[0];
  if (!target) return undefined;
  const parts = target.startsWith('/') ? [] : from.split('/').slice(0, -1);
  for (const part of target.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (parts.length === 0) return undefined;
      parts.pop();
    } else parts.push(decodeURIComponent(part));
  }
  return parts.join('/') || undefined;
}

function blocks(text: string, path: string, onOpen: (file: string) => void): ReactNode[] {
  const lines = text.split('\n');
  const out: ReactNode[] = [];
  const inl = (s: string) => inline(s, path, onOpen);
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const fence = line.match(/^\s*(```|~~~)/);
    if (fence) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trimStart().startsWith(fence[1])) code.push(lines[i++]);
      i++;
      out.push(
        <pre key={out.length}>
          <code>{code.join('\n')}</code>
        </pre>,
      );
      continue;
    }
    const heading = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (heading) {
      const Tag = `h${heading[1].length}` as 'h1';
      out.push(<Tag key={out.length}>{inl(heading[2])}</Tag>);
      i++;
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      out.push(<hr key={out.length} />);
      i++;
      continue;
    }
    if (/^\s*>/.test(line)) {
      const quote: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        quote.push(lines[i++].replace(/^\s*>\s?/, ''));
      }
      out.push(<blockquote key={out.length}>{blocks(quote.join('\n'), path, onOpen)}</blockquote>);
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1] ?? '')) {
      const cells = (row: string) =>
        row
          .trim()
          .replace(/^\||\|$/g, '')
          .split('|')
          .map((c) => c.trim());
      const head = cells(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(cells(lines[i++]));
      out.push(
        <table key={out.length}>
          <thead>
            <tr>
              {head.map((c, k) => (
                <th key={k}>{inl(c)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={r}>
                {row.map((c, k) => (
                  <td key={k}>{inl(c)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>,
      );
      continue;
    }
    const item = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
    if (item.test(line)) {
      const ordered = /\d/.test(line.match(item)![2]);
      const items: string[] = [];
      while (i < lines.length && lines[i].trim() !== '') {
        const m = lines[i].match(item);
        if (m && m[1].length < 2) items.push(m[3]);
        else if (items.length > 0) items[items.length - 1] += `\n${lines[i]}`;
        else break;
        i++;
      }
      // An indented item with no list above: plain text, read once.
      if (items.length === 0) {
        out.push(<p key={out.length}>{inl(lines[i++].trim())}</p>);
        continue;
      }
      const List = ordered ? 'ol' : 'ul';
      out.push(
        <List key={out.length}>
          {items.map((it, k) => {
            const [first, ...rest] = it.split('\n');
            const nested = rest.map((r) => r.replace(/^ {2,4}/, '')).join('\n');
            return (
              <li key={k}>
                {inl(first)}
                {nested.trim() && blocks(nested, path, onOpen)}
              </li>
            );
          })}
        </List>,
      );
      continue;
    }
    if (line.trim() === '') {
      i++;
      continue;
    }
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,6}\s|\s*(```|~~~|>)|\s*([-*+]|\d+[.)])\s)/.test(lines[i])
    ) {
      para.push(lines[i++].trim());
    }
    if (para.length === 0) para.push(lines[i++]);
    out.push(<p key={out.length}>{inl(para.join(' '))}</p>);
  }
  return out;
}

const INLINE = /(`[^`]+`)|\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|(\*\*|__)(.+?)\4|(\*|_)(.+?)\6/;

function inline(text: string, path: string, onOpen: (file: string) => void): ReactNode {
  const out: ReactNode[] = [];
  let rest = text;
  while (rest) {
    const m = rest.match(INLINE);
    if (!m || m.index === undefined) {
      out.push(rest);
      break;
    }
    if (m.index > 0) out.push(rest.slice(0, m.index));
    const key = out.length;
    if (m[1]) out.push(<code key={key}>{m[1].slice(1, -1)}</code>);
    else if (m[2])
      out.push(<Link key={key} label={m[2]} href={m[3]} path={path} onOpen={onOpen} />);
    else if (m[4]) out.push(<strong key={key}>{inline(m[5], path, onOpen)}</strong>);
    else out.push(<em key={key}>{inline(m[7], path, onOpen)}</em>);
    rest = rest.slice(m.index + m[0].length);
  }
  return out.length === 1 ? out[0] : <Fragment>{out}</Fragment>;
}

function Link(props: { label: string; href: string; path: string; onOpen: (f: string) => void }) {
  const { label, href, path, onOpen } = props;
  // Only the web's own addresses leave the page; any other scheme (javascript:…) is plain text.
  if (/^https?:\/\//i.test(href)) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {label}
      </a>
    );
  }
  const file = /^[a-z][a-z0-9+.-]*:/i.test(href) ? undefined : resolveLink(path, href);
  if (!file) return <span>{label}</span>;
  return (
    <button type="button" className="link-button" title={file} onClick={() => onOpen(file)}>
      {label}
    </button>
  );
}
