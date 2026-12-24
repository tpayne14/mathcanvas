export interface Env {
  [name: string]: string | undefined;
}
export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
export type Run = (args: string[], options: { env: Env; input?: string }) => Promise<void>;

export const PREVIEW: Readonly<{
  worker: string;
  database: string;
  bucket: string;
  pages: string;
  branch: string;
  jurisdiction: string;
}>;
export const INPUTS: [name: string, kind: string, shown: string][];
export class Stop extends Error {}
export function requireInputs(env: Env, inputs?: typeof INPUTS): void;
export function redactor(env: Env): (text: unknown) => string;
export const INVITE_SQL: string;
export function ownerAddresses(env: Env): string[];
export function allowed(method: string, pathname: string, body?: unknown, databaseId?: string): boolean;
export function parseJsonc(text: string): unknown;
export function previewConfig(source: unknown, databaseId: string, clientId: string): Record<string, unknown>;
export function wranglerEnv(env: Env): Env;
export function deploy(options: {
  env: Env;
  fetch: Fetch;
  run: Run;
  log(text: string): void;
  root: string;
  files?: {
    readFile(file: string, encoding: "utf8"): Promise<string>;
    writeFile(file: string, content: string): Promise<void>;
    rm(file: string, options: { force: boolean }): Promise<void>;
  };
}): Promise<void>;
export function check(options: {
  env: Env;
  fetch: Fetch;
  log(text: string): void;
  tries?: number;
  wait?(ms: number): Promise<void>;
}): Promise<void>;
export function main(argv: string[], env: Env, root: string): Promise<number>;
