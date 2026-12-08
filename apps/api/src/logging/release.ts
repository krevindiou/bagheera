import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// The root package.json, copied here by docker/Dockerfile.api's runtime stage.
const RELEASE_FILE = join(import.meta.dirname, '../../release.json');

/** The Sentry release of this build; none outside the production image. */
export function readRelease(file: string = RELEASE_FILE): string | undefined {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return undefined;
    }
    throw error;
  }
  const { version } = JSON.parse(text) as { version?: unknown };
  if (typeof version !== 'string' || version.trim() === '') {
    throw new Error(`${file} has no version`);
  }
  return `bagheera-api@${version}`;
}
