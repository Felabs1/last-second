// The little of a database that the server uses. Node's own SQLite fits as it
// is (server/node.ts); Cloudflare's gets a thin coat (server/cloudflare.ts).
export type Value = string | number | null;
export interface Db {
  exec(sql: string): void; close(): void;
  prepare(sql: string): { all(...v: Value[]): Record<string, unknown>[]; get(...v: Value[]): Record<string, unknown> | undefined; run(...v: Value[]): unknown };
}
