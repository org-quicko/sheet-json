import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';

/**
 * Renders the Homebrew cask for a published desktop release.
 *
 * Every `{{sha256:<target>}}` placeholder must be filled from a checksum that is
 * present in `SHA256SUMS`, or the render fails and no tap commit happens: a cask
 * with a wrong checksum installs a build nobody vouched for.
 *
 *   node desktop/tools/render-cask.mjs --version 2026.12.15 \
 *     --checksums SHA256SUMS --out Casks/sheet-tools.rb
 */

const template = new URL('../packaging/homebrew/sheet-tools.rb.tmpl', import.meta.url);

/** `<sha256>  Sheet-Tools-mac-arm64.zip`, as `sha256sum` writes it. */
const checksumLine = /^([0-9a-f]{64})\s+\*?(\S+)$/;

/** Homebrew's own install-step tokens, which the cask passes through unchanged. */
const homebrewTokens = new Set(['{{appdir}}']);

/**
 * Reads `SHA256SUMS` into a map keyed by target: `mac-arm64` from `Sheet-Tools-mac-arm64.zip`.
 * Only the macOS zips are kept, because they are what the cask installs.
 */
function parseChecksums(contents) {
  const checksums = new Map();
  for (const line of contents.split('\n')) {
    const match = checksumLine.exec(line.trim());
    if (!match) continue;
    const [, sha, filename] = match;
    const target = /^Sheet-Tools-(mac-[a-z0-9]+)\.zip$/.exec(filename)?.[1];
    if (target) checksums.set(target, sha);
  }
  if (checksums.size === 0) throw new Error('no macOS zip checksums in the checksum file');
  return checksums;
}

function render(source, version, checksums) {
  const missing = [];
  const rendered = source
    .replaceAll('{{version}}', version)
    .replaceAll(/\{\{sha256:([a-z0-9-]+)\}\}/g, (_, target) => {
      const sha = checksums.get(target);
      if (!sha) missing.push(target);
      return sha ?? '';
    });

  if (missing.length > 0) {
    throw new Error(`no checksum for ${missing.join(', ')}: release artifacts are incomplete`);
  }
  const leftover = rendered.match(/\{\{[^}]+\}\}/g)?.find((token) => !homebrewTokens.has(token));
  if (leftover) throw new Error(`unfilled placeholder ${leftover} in the cask template`);
  return rendered;
}

const { values } = parseArgs({
  options: {
    version: { type: 'string' },
    checksums: { type: 'string' },
    out: { type: 'string' },
  },
  strict: true,
});
for (const flag of ['version', 'checksums', 'out']) {
  if (!values[flag]) throw new Error(`--${flag} is required`);
}

const checksums = parseChecksums(await readFile(values.checksums, 'utf8'));
await writeFile(values.out, render(await readFile(template, 'utf8'), values.version, checksums));
console.log(`${values.out}  sheet-tools ${values.version}  (${[...checksums.keys()].sort().join(', ')})`);
