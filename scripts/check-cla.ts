/**
 * The CLA check (CONTRIBUTING.md, "Signing"). A pull request passes when everyone who wrote a commit in it,
 * and the person who opened it, is exempt (the owner, bots) or has a line in .github/cla/signatures.txt for
 * the current version of the CLA. It needs no secrets and no third-party action: the workflow runs it on the
 * pull request's own files with a read-only token.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** The version in CLA.md ("**Version 1.0**"). A new version asks everyone to sign again. */
export const CLA_VERSION = "1.0";

export interface Signatures {
  exempt: Set<string>;
  signed: Map<string, { name: string; date: string }>;
  /** Lines that look like signatures but are for another version or are malformed. */
  problems: string[];
}

export function parseSignatures(text: string): Signatures {
  const out: Signatures = { exempt: new Set(), signed: new Map(), problems: [] };
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith("#")) return;
    const exempt = /^exempt:\s*(\S+)$/i.exec(line);
    if (exempt) {
      out.exempt.add(exempt[1]!.toLowerCase());
      return;
    }
    const parts = line.split("|").map((p) => p.trim());
    const [login, name, date, version] = parts;
    if (parts.length !== 4 || !login || !name || !date || !version) {
      out.problems.push(`line ${i + 1}: expected "username | Name | YYYY-MM-DD | CLA v${CLA_VERSION}"`);
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      out.problems.push(`line ${i + 1}: the date must be YYYY-MM-DD`);
      return;
    }
    if (version !== `CLA v${CLA_VERSION}`) {
      out.problems.push(`line ${i + 1}: ${login} signed "${version}", not the current CLA v${CLA_VERSION}`);
      return;
    }
    out.signed.set(login.toLowerCase(), { name, date });
  });
  return out;
}

/** The authors who still need to sign. A null login is a commit whose email isn't linked to a GitHub account. */
export function unsigned(authors: readonly (string | null)[], sigs: Signatures): (string | null)[] {
  const missing: (string | null)[] = [];
  for (const author of authors) {
    if (author === null) {
      if (!missing.includes(null)) missing.push(null);
      continue;
    }
    const login = author.toLowerCase();
    if (sigs.exempt.has(login) || sigs.signed.has(login)) continue;
    if (!missing.includes(author)) missing.push(author);
  }
  return missing;
}

interface PullCommit {
  author: { login: string } | null;
  commit: { author?: { email?: string } };
}

/** Everyone who wrote a commit in the pull request, and who opened it. Trailers like Co-authored-by don't count. */
async function pullAuthors(repo: string, pull: string, opener: string, token: string): Promise<(string | null)[]> {
  const authors: (string | null)[] = [opener];
  for (let page = 1; ; page++) {
    const res = await fetch(`https://api.github.com/repos/${repo}/pulls/${pull}/commits?per_page=100&page=${page}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
    });
    if (!res.ok) throw new Error(`GitHub answered ${res.status} for the pull request's commits`);
    const commits = (await res.json()) as PullCommit[];
    for (const c of commits) authors.push(c.author?.login ?? null);
    if (commits.length < 100) return authors;
  }
}

async function main() {
  const { GITHUB_REPOSITORY, PR_NUMBER, PR_AUTHOR, GH_TOKEN } = process.env;
  if (!GITHUB_REPOSITORY || !PR_NUMBER || !PR_AUTHOR || !GH_TOKEN) {
    throw new Error("Needs GITHUB_REPOSITORY, PR_NUMBER, PR_AUTHOR and GH_TOKEN.");
  }
  const sigs = parseSignatures(readFileSync(".github/cla/signatures.txt", "utf8"));
  for (const problem of sigs.problems) console.log(`::warning file=.github/cla/signatures.txt::${problem}`);
  const missing = unsigned(await pullAuthors(GITHUB_REPOSITORY, PR_NUMBER, PR_AUTHOR, GH_TOKEN), sigs);
  if (!missing.length) {
    console.log("Everyone in this pull request has signed the CLA, or needs no signature.");
    return;
  }
  for (const who of missing) {
    console.log(
      who === null
        ? "::error::A commit's email isn't linked to a GitHub account, so its author can't be checked. Link the email in GitHub's settings, or commit with an address that is."
        : `::error::${who} hasn't signed the CLA yet. Add a line to .github/cla/signatures.txt (see CONTRIBUTING.md, "Signing").`,
    );
  }
  process.exitCode = 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error: unknown) => {
    console.log(`::error::${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
