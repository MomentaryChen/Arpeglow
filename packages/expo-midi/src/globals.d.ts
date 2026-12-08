// No DOM / Node types in this package (see tsconfig.json). Hermes, Node and browsers all have these.
declare const performance: { now(): number };
declare const console: { warn(...args: unknown[]): void };
