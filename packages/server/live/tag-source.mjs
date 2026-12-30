// Used by live-server.mjs; kept separate so it can be unit-tested.

/** Adds data-mide-src="file:line" to intrinsic JSX elements (lowercase tags). */
export function tagSource(code, file) {
  const lineStarts = [0];
  for (let i = 0; i < code.length; i++) if (code[i] === '\n') lineStarts.push(i + 1);
  const lineAt = (offset) => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
  // "<div" not preceded by an identifier character (which would be a generic: useState<number>).
  return code.replace(/(^|[^\w$.\])])<([a-z][\w-]*)(?=[\s>/])/g, (match, before, tag, offset) => {
    const at = offset + before.length;
    return `${before}<${tag} data-mide-src="${file}:${lineAt(at)}"`;
  });
}
