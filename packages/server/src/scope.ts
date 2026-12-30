/**
 * Whose error is a red build (ADR-0043): the files named by the errors, against the files the
 * agent changed.
 */

/** Files a build or a test run can name in its errors. */
const SOURCE =
  /(?:[A-Za-z]:)?[\w@.+~()[\]\\/-]*[\w-]\.(?:tsx?|jsx?|mjs|cjs|vue|svelte|css|scss|less|html|json|java|kt|py|go|rs)\b/g;

/**
 * The source files named by the errors of a build, with `/` and without what comes before the
 * folder the build ran in (`…/stage/`): two builds of the same sources name the same files.
 */
export function errorFiles(errors: string[]): string[] {
  const files = new Set<string>();
  for (const error of errors) {
    for (const found of error.match(SOURCE) ?? []) {
      const file = found
        .replace(/\\/g, '/')
        .replace(/^.*\/stage\//, '')
        .replace(/^\.\//, '');
      // A package (`left-pad/index.js` of node_modules) is not a file of the project.
      if (file && !file.includes('node_modules/')) files.add(file);
    }
  }
  return [...files];
}

/** Whether two paths name the same file, one of them possibly written from higher up. */
export function sameFile(a: string, b: string): boolean {
  return a === b || a.endsWith(`/${b}`) || b.endsWith(`/${a}`);
}

/**
 * Whether the errors name files, and none of them is a file the agent changed. Without a file
 * named, nothing can be said: false, the error stays the agent's.
 */
export function noneChanged(files: string[], changed: string[]): boolean {
  return files.length > 0 && !files.some((file) => changed.some((mine) => sameFile(file, mine)));
}
