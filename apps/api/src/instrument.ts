import { initSentry } from './logging/sentry.js';

// Its own module, imported first by main.ts: ESM evaluates every import before
// the importer's body, so a bare `initSentry()` call in main.ts would run
// after the instrumented libraries were loaded.
initSentry();
