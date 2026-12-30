/** Builds the translator of a dictionary: whole texts first, then those with values in them. */
export function translator(english: Record<string, string>): (french: string) => string {
  const literal = (key: string) => key.replace(/\{\d+\}/g, '');
  const templates = Object.keys(english)
    .filter((key) => /\{\d+\}/.test(key))
    // The most precise first: « Modèle à valider : {1} pour {2} » before « {1} : {2} ».
    .sort((a, b) => literal(b).length - literal(a).length)
    .map((key) => ({
      english: english[key],
      holes: [...key.matchAll(/\{(\d+)\}/g)].map((m) => m[1]),
      pattern: new RegExp(
        `^${key
          .split(/\{\d+\}/)
          .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
          .join('([\\s\\S]*?)')}$`,
      ),
    }));
  const known = new Map<string, string>();

  const translate = (french: string, depth = 0): string => {
    if (Object.hasOwn(english, french)) return english[french];
    if (depth > 3 || french.length > 2000) return french;
    for (const { english: text, holes, pattern } of templates) {
      const match = pattern.exec(french);
      if (!match) continue;
      return text.replace(/\{(\d+)\}/g, (_, hole: string) =>
        translate(match[holes.indexOf(hole) + 1] ?? '', depth + 1),
      );
    }
    return french;
  };
  return (french) => {
    const done = known.get(french);
    if (done !== undefined) return done;
    const text = translate(french);
    if (known.size > 2000) known.clear();
    known.set(french, text);
    return text;
  };
}
