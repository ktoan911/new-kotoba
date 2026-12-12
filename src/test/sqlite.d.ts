/** The part of Node's built-in `node:sqlite` the fake Turso server uses (the app has no Node types). */
declare module 'node:sqlite' {
  interface StatementSync {
    all(...params: (string | number | bigint | null)[]): Record<string, unknown>[]
  }
  export class DatabaseSync {
    constructor(path: string)
    prepare(sql: string): StatementSync
    close(): void
  }
}
