import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readRelease } from './release.js';

describe('readRelease', () => {
  let directory: string;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'release-'));
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  function write(text: string): string {
    const file = join(directory, 'release.json');
    writeFileSync(file, text);
    return file;
  }

  it.each(['3.0.0', '3.1.0-rc.1'])('names the release after version %s', (version) => {
    expect(readRelease(write(JSON.stringify({ version })))).toBe(`bagheera-api@${version}`);
  });

  it('returns nothing without the file', () => {
    expect(readRelease(join(directory, 'absent.json'))).toBeUndefined();
  });

  it.each([
    ['no version', '{}'],
    ['an empty one', '{"version":""}'],
    ['a blank one', '{"version":"  "}'],
    ['a number', '{"version":3}'],
  ])('throws on a file with %s', (_label, text) => {
    expect(() => readRelease(write(text))).toThrow('has no version');
  });

  it('throws on malformed JSON', () => {
    expect(() => readRelease(write('{'))).toThrow(SyntaxError);
  });

  it('throws on a path it cannot read', () => {
    expect(() => readRelease(directory)).toThrow('EISDIR');
  });
});
