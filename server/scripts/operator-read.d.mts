export declare const REASONS: Record<"problem" | "request" | "security" | "legal", string>;
export declare const USAGE: string;

export interface Args {
  organization: string;
  classId: string | null;
  reason: string;
  sql: string;
  env: string;
  remote: boolean;
  persistTo: string | null;
}

export declare function parse(argv: string[]): Args;
export declare function logSql(args: Args, id: string, now: number): string;
export declare function reminder(args: Args, now: number): string;
export declare function look(
  args: Args,
  run: (sql: string) => Promise<unknown[]>,
  print: (text: string) => void,
  now?: number,
): Promise<void>;
export declare function wranglerRun(args: Args): (sql: string) => Promise<unknown[]>;
