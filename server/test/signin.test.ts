// Sign-in and invitations (docs/phase3-plan.md, step B2), on the deployed bundle in workerd, against a made-up
// provider that signs real tokens.
import { deleteExpired } from "../src/cleanup";
import type { Miniflare } from "miniflare";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { parseErrorBody } from "../../shared/api";
import { accountFor } from "../src/auth/accounts";
import { PROVIDERS, type Provider } from "../src/auth/providers";
import { newId } from "../src/ids";
import { bundleWorker } from "./build";
import { Browser, GOOGLE_BINDINGS, SITE, untilLimited } from "./client";
import { startWorker } from "./d1";
import { CLIENT_SECRET, ISSUER, makeProvider, type FakeProvider, type Person, type Tweaks } from "./provider";

const DAY = 86_400_000;
const OWNER = "owner@example.test";

let mf: Miniflare;
let db: D1Database;
let logs: string[];
let provider: FakeProvider;
let script: string;
let addresses = 0;

beforeAll(async () => {
  provider = await makeProvider();
  script = (await bundleWorker("server/src/index.ts")).code;
  ({ mf, db, logs } = await startWorker({
    script,
    bindings: { ...GOOGLE_BINDINGS, OWNER_EMAILS: ` ${OWNER.toUpperCase()}, ` },
    outbound: provider.handle,
  }));
});
afterAll(() => mf?.dispose());

beforeEach(async () => {
  await db.batch(
    ["sign_ins", "sessions", "invitations", "boards", "organizations", "users"].map((t) =>
      db.prepare(`DELETE FROM ${t}`),
    ),
  );
});

/** A browser at an address of its own, so tests don't share a rate limit. */
const browser = () => new Browser(mf, `198.51.100.${++addresses}`);

const teacher: Person = { sub: "g-100", email: "Teacher@Example.test", email_verified: true, name: "Tess Teacher" };

async function invite(email: string, organizationId: string | null = null, { admin = false, expires = 14 } = {}) {
  const invitation = newId();
  await db
    .prepare(
      `INSERT INTO invitations (id, email, organization_id, is_admin, created_at, expires_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6)`,
    )
    .bind(
      invitation,
      email.toLowerCase(),
      organizationId,
      Number(admin),
      Date.now() - 20 * DAY,
      Date.now() + expires * DAY,
    )
    .run();
  return invitation;
}

async function school(name = "A school") {
  const organization = newId();
  await db.prepare("INSERT INTO organizations VALUES (?1, 'school', ?2, 0)").bind(organization, name).run();
  return organization;
}

const count = async (table: string) => (await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<number>("n"))!;

async function everything(): Promise<string> {
  const tables = (await db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all<{ name: string }>())
    .results;
  const rows = await Promise.all(
    tables
      .filter(({ name }) => !name.startsWith("_") && !name.startsWith("sqlite_"))
      .map(async ({ name }) => (await db.prepare(`SELECT * FROM ${name}`).all()).results),
  );
  return JSON.stringify(rows);
}

async function me(who: Browser) {
  const reply = await who.get("/api/auth/me");
  return reply.status === 200
    ? (reply.json as { user: { id: string; email: string; owner: boolean }; organizations: Record<string, unknown>[] })
    : null;
}

describe("starting to sign in", () => {
  it("sends the browser to the provider with PKCE, state and nonce, and a short cookie", async () => {
    const who = browser();
    const reply = await who.get("/api/auth/start?provider=google");
    expect(reply.status).toBe(303);
    const to = new URL(reply.headers.get("Location")!);
    expect(to.origin).toBe(ISSUER);
    const asked = Object.fromEntries(to.searchParams);
    expect(asked).toMatchObject({
      response_type: "code",
      scope: "openid email profile",
      code_challenge_method: "S256",
      redirect_uri: `${SITE}/api/auth/callback/google`,
    });
    for (const name of ["state", "nonce", "code_challenge"]) expect(asked[name]).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(reply.headers.get("Set-Cookie")).toMatch(
      /^__Host-mathcanvas-signin=[A-Za-z0-9_-]{43}; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=600$/,
    );
    expect(reply.text + reply.headers.get("Location")).not.toContain(CLIENT_SECRET);
    // Only the hash of the cookie's token is kept.
    expect(await everything()).not.toContain(who.cookies.get("__Host-mathcanvas-signin"));
  });

  it("comes back only to a page of this site", async () => {
    await invite(teacher.email!);
    for (const [asked, landed] of [
      ["/class", "/class"],
      ["/", "/"],
      ["https://evil.test/", "/"],
      ["//evil.test", "/"],
      ["/api/auth/me", "/"],
    ]) {
      const who = browser();
      expect(await who.signIn(provider, teacher, {}, `&return=${encodeURIComponent(asked!)}`), asked).toBe(landed);
    }
  });

  it("offers only providers that are set up", async () => {
    expect((await browser().get("/api/auth/providers")).json).toEqual({
      providers: [{ id: "google", name: "Google" }],
    });
    const bare = await startWorker({ script });
    try {
      const who = new Browser(bare.mf);
      expect((await who.get("/api/auth/providers")).json).toEqual({ providers: [] });
      for (const path of ["/api/auth/start?provider=google", "/api/auth/callback/google?code=x&state=y"]) {
        expect((await who.get(path)).status, path).toBe(404);
      }
    } finally {
      await bare.mf.dispose();
    }
    for (const path of ["/api/auth/start", "/api/auth/start?provider=microsoft"]) {
      expect((await browser().get(path)).status, path).toBe(404);
    }
  });
});

describe("signing in", () => {
  it("makes an invited teacher an account and a space of their own, and uses the invitation up", async () => {
    await invite(teacher.email!);
    const who = browser();
    expect(await who.signIn(provider, teacher)).toBe("/");
    expect(await me(who)).toMatchObject({
      user: { email: "Teacher@Example.test", owner: false },
      organizations: [{ name: "Tess Teacher", kind: "individual", admin: true }],
    });
    expect(await db.prepare("SELECT provider, subject FROM users").first()).toEqual({
      provider: "google",
      subject: "g-100",
    });
    expect(await db.prepare("SELECT accepted_at FROM invitations").first<number>("accepted_at")).toBeGreaterThan(0);
    // Someone else with that address can't use it again.
    const other = browser();
    expect(await other.signIn(provider, { ...teacher, sub: "g-200" })).toBe("/?sign-in=not-invited");
    expect(other.signedIn).toBe(false);
  });

  it("joins the inviting school instead", async () => {
    const at = await school("Hill High");
    await invite(teacher.email!, at, { admin: true });
    const who = browser();
    await who.signIn(provider, teacher);
    expect((await me(who))!.organizations).toEqual([
      { id: at, name: "Hill High", kind: "school", admin: true, license: { live: false, until: null } },
    ]);
    expect(await count("organizations")).toBe(1);
  });

  it("knows an account by the provider and its subject, not by the address", async () => {
    await invite(teacher.email!);
    const first = browser();
    await first.signIn(provider, teacher);
    const id = (await me(first))!.user.id;
    const later = browser();
    await later.signIn(provider, { ...teacher, email: "new@example.test" });
    expect((await me(later))!.user).toMatchObject({ id, email: "new@example.test" });
    // An address the provider doesn't vouch for is never stored.
    const unsure = browser();
    await unsure.signIn(provider, { ...teacher, email: "unsure@example.test", email_verified: false });
    expect((await me(unsure))!.user).toMatchObject({ id, email: "new@example.test" });
    expect(await count("users")).toBe(1);
  });

  it("keeps two providers with one address apart", async () => {
    const google = PROVIDERS[0]!;
    const another: Provider = { ...google, id: "microsoft", name: "Another" };
    const claims = { sub: "same-subject", email: teacher.email, email_verified: true, name: "T" };
    await invite(teacher.email!);
    const one = await accountFor(db, google, claims, Date.now());
    expect(await accountFor(db, another, claims, Date.now())).toEqual({ refused: "not-invited" });
    await invite(teacher.email!);
    const two = await accountFor(db, another, claims, Date.now());
    expect("userId" in one && "userId" in two && one.userId !== two.userId).toBe(true);
    expect(await count("users")).toBe(2);
  });

  it("stores nothing about someone who wasn't invited", async () => {
    await invite("someone.else@example.test");
    for (const tweak of [{}, { claims: { email: undefined } }]) {
      const who = browser();
      expect(await who.signIn(provider, teacher, tweak)).toMatch(/^\/\?sign-in=(not-invited|unverified-email)$/);
      expect(who.signedIn).toBe(false);
    }
    expect([await count("users"), await count("organizations"), await count("sessions")]).toEqual([0, 0, 0]);
    expect(await count("sign_ins")).toBe(0);
    expect((await everything()).toLowerCase()).not.toMatch(/teacher@|g-100|tess/);
  });

  it("matches an invitation only to an address the provider vouches for", async () => {
    await invite(teacher.email!);
    for (const verified of [false, undefined, "true"]) {
      const who = browser();
      const person = { ...teacher, email_verified: verified as boolean };
      expect(await who.signIn(provider, person), String(verified)).toBe("/?sign-in=unverified-email");
      expect(who.signedIn).toBe(false);
    }
    expect(await count("users")).toBe(0);
    expect(await db.prepare("SELECT accepted_at FROM invitations").first("accepted_at")).toBeNull();
  });

  it("takes no invitation that has expired or been withdrawn", async () => {
    await invite(teacher.email!, null, { expires: -1 });
    const withdrawn = await invite(teacher.email!);
    await db.prepare("UPDATE invitations SET withdrawn_at = 1 WHERE id = ?1").bind(withdrawn).run();
    expect(await browser().signIn(provider, teacher)).toBe("/?sign-in=not-invited");
    expect(await count("users")).toBe(0);
  });

  it("gives a new session every time, and never takes up one that was there before", async () => {
    await invite(teacher.email!);
    const who = browser();
    who.cookies.set("__Host-mathcanvas-session", "P".repeat(43));
    await who.signIn(provider, teacher);
    const first = who.cookies.get("__Host-mathcanvas-session")!;
    expect(first).not.toBe("P".repeat(43));
    const planted = browser();
    planted.cookies.set("__Host-mathcanvas-session", "P".repeat(43));
    expect(await me(planted)).toBeNull();

    await who.signIn(provider, teacher);
    expect(who.cookies.get("__Host-mathcanvas-session")).not.toBe(first);
    const old = browser();
    old.cookies.set("__Host-mathcanvas-session", first);
    expect(await me(old)).toBeNull();
    expect(await count("sessions")).toBe(1);
  });

  it("keeps a shared device signed in for 8 hours, without a lasting cookie", async () => {
    await invite(teacher.email!);
    const who = browser();
    await who.signIn(provider, teacher, {}, "&shared=1");
    const row = await db.prepare("SELECT shared_device, expires_at - created_at AS lasts FROM sessions").first();
    expect(row).toEqual({ shared_device: 1, lasts: 8 * 3_600_000 });
  });
});

describe("a sign-in that isn't what it should be", () => {
  const refused = async (who: Browser, path: string) => {
    const reply = await who.get(path);
    expect(reply.headers.get("Location")).toBe("/?sign-in=failed");
    expect(who.signedIn).toBe(false);
    expect(await count("sessions")).toBe(0);
  };

  beforeEach(() => invite(teacher.email!));

  const attacks: [string, Tweaks][] = [
    ["a different nonce", { claims: { nonce: "x".repeat(43) } }],
    ["no nonce", { claims: { nonce: undefined } }],
    ["another issuer", { claims: { iss: "https://evil.test" } }],
    ["another app as the audience", { claims: { aud: "another-client" } }],
    ["an extra audience", { claims: { aud: [GOOGLE_BINDINGS.GOOGLE_CLIENT_ID, "another-client"] } }],
    ["an expired token", { claims: { exp: Math.floor(Date.now() / 1000) - 600 } }],
    ["content changed after signing", { tamper: true }],
    ["a signature by another key", { otherKey: true }],
    ["no subject", { claims: { sub: undefined } }],
  ];
  it.each(attacks)("refuses %s", async (_, tweaks) => {
    const who = browser();
    expect(await who.signIn(provider, teacher, tweaks)).toBe("/?sign-in=failed");
    expect(who.signedIn).toBe(false);
    expect([await count("users"), await count("sessions")]).toEqual([0, 0]);
  });

  it("refuses a state or issuer in the answer that isn't the one sent", async () => {
    const wrong: Record<string, string>[] = [{ state: "y".repeat(43) }, { iss: "https://evil.test" }];
    for (const params of wrong) {
      const who = browser();
      const at = await who.start();
      await refused(who, who.callbackPath(at, { code: provider.consent(at, teacher), ...params }));
    }
  });

  it("refuses a callback in another browser, and one whose cookie has run out", async () => {
    const victim = browser();
    const attacker = browser();
    const at = await attacker.start();
    await refused(victim, victim.callbackPath(at, { code: provider.consent(at, teacher) }));

    // A victim part way through their own sign-in can't be given someone else's answer either.
    await victim.start();
    await refused(victim, victim.callbackPath(at, { code: provider.consent(at, teacher) }));

    const slow = browser();
    const later = await slow.start();
    await db.prepare("UPDATE sign_ins SET expires_at = 1").run();
    await refused(slow, slow.callbackPath(later, { code: provider.consent(later, teacher) }));
  });

  it("refuses a callback played again", async () => {
    const who = browser();
    const at = await who.start();
    const cookie = who.cookies.get("__Host-mathcanvas-signin")!;
    const path = who.callbackPath(at, { code: provider.consent(at, teacher) });
    expect((await who.get(path)).headers.get("Location")).toBe("/");

    // The same answer, with the cookie put back.
    const thief = browser();
    thief.cookies.set("__Host-mathcanvas-signin", cookie);
    expect((await thief.get(path)).headers.get("Location")).toBe("/?sign-in=failed");
    expect(thief.signedIn).toBe(false);

    // Nor with a fresh answer from the provider for the same sign-in: the sign-in itself is used up.
    thief.cookies.set("__Host-mathcanvas-signin", cookie);
    const again = who.callbackPath(at, { code: provider.consent(at, teacher) });
    expect((await thief.get(again)).headers.get("Location")).toBe("/?sign-in=failed");
    expect(await count("sessions")).toBe(1);
  });

  it("fails when the code was asked for by another sign-in (PKCE)", async () => {
    const attacker = browser();
    const stolen = provider.consent(await attacker.start(), teacher);
    const who = browser();
    await refused(who, who.callbackPath(await who.start(), { code: stolen }));
  });

  it("says so when the person refuses consent", async () => {
    const who = browser();
    const at = await who.start();
    const reply = await who.get(who.callbackPath(at, { error: "access_denied" }));
    expect(reply.headers.get("Location")).toBe("/?sign-in=denied");
    expect(who.signedIn).toBe(false);
    expect(await count("sign_ins")).toBe(0);
  });

  it("logs no address, name, code, state or cookie", async () => {
    logs.length = 0;
    const who = browser();
    const at = await who.start();
    const code = provider.consent(at, teacher);
    await who.get(who.callbackPath(at, { code }));
    const session = who.cookies.get("__Host-mathcanvas-session")!;
    await who.get("/api/auth/me");
    await new Promise((resolve) => setTimeout(resolve, 200));
    const printed = logs.join("");
    expect(printed).toContain("/api/auth/callback/:provider");
    for (const secret of [code, session, new URL(at).searchParams.get("state")!, teacher.email!, "Tess", "g-100"]) {
      expect(printed).not.toContain(secret);
    }
    expect(printed).not.toContain(who.address);
  });
});

describe("the log of sign-ins and refusals (docs/asvs-check.md, chapter 16)", () => {
  /** What was printed since `logs` was emptied, once it has arrived. */
  async function printed(word: string): Promise<string> {
    await expect.poll(() => logs.join("\n")).toContain(word);
    return logs.join("\n");
  }

  it("says how each sign-in ended", async () => {
    logs.length = 0;
    await browser().signIn(provider, teacher);
    await printed("sign_in_not_invited");

    await invite(teacher.email!);
    logs.length = 0;
    await browser().signIn(provider, teacher, { otherKey: true });
    // With the kind of what went wrong, and none of the provider's words.
    expect(await printed("sign_in_failed")).toContain("error");

    logs.length = 0;
    const who = browser();
    await who.get(who.callbackPath(await who.start(), { error: "access_denied" }));
    await printed("sign_in_denied");

    logs.length = 0;
    await browser().signIn(provider, teacher);
    await printed("sign_in_ok");
  });

  it("says when the access rules refused, which looks like nothing being there", async () => {
    await invite(teacher.email!);
    const who = browser();
    await who.signIn(provider, teacher);
    logs.length = 0;
    expect((await who.get("/api/classes/AAAAAAAAAAAAAAAAAAAAAA")).status).toBe(404);
    expect(await printed("access_refused")).not.toContain("AAAAAAAAAAAAAAAAAAAAAA");
  });
});

describe("limits and signing out", () => {
  it("counts the addresses of one IPv6 network as one", async () => {
    let host = 0;
    const start = () => new Browser(mf, `2001:db8:5:6::${++host}`).get("/api/auth/start?provider=google");
    const starts = await untilLimited(30, start);
    expect(starts.last.status).toBe(429);
    const elsewhere = new Browser(mf, "2001:db8:5:7::1");
    expect((await elsewhere.get("/api/auth/start?provider=google")).status).toBe(303);
  });

  it("stops an address that starts or returns too often, and nobody else", async () => {
    const hammer = browser();
    const start = () => hammer.get("/api/auth/start?provider=google");
    const starts = await untilLimited(30, start);
    expect(starts.passed).toBeGreaterThanOrEqual(30);
    expect([starts.last.status, parseErrorBody(starts.last.json).error.code]).toEqual([429, "rate_limited"]);
    expect((await browser().get("/api/auth/start?provider=google")).status).toBe(303);

    const returns = browser();
    const back = await untilLimited(30, () => returns.get("/api/auth/callback/google?code=x&state=y"));
    expect(back.last.status).toBe(429);
    expect(await everything()).not.toContain(hammer.address);
  });

  it("signs out here, or everywhere", async () => {
    await invite(teacher.email!);
    const [laptop, phone, tablet] = [browser(), browser(), browser()];
    for (const device of [laptop, phone, tablet]) await device.signIn(provider, teacher);
    const kept = laptop.cookies.get("__Host-mathcanvas-session")!;
    expect((await laptop.post("/api/auth/sign-out")).status).toBe(200);
    expect(laptop.signedIn).toBe(false);
    laptop.cookies.set("__Host-mathcanvas-session", kept);
    expect(await me(laptop)).toBeNull();
    expect(await me(phone)).not.toBeNull();
    expect((await phone.post("/api/auth/sign-out-everywhere")).status).toBe(200);
    expect([await me(phone), await me(tablet)]).toEqual([null, null]);
    expect((await tablet.post("/api/auth/sign-out-everywhere")).status).toBe(401);
  });
});

describe("invitations", () => {
  async function signedIn(person: Person, organizationId: string | null = null, admin = false) {
    await invite(person.email!, organizationId, { admin });
    const who = browser();
    await who.signIn(provider, person);
    return who;
  }
  const person = (n: string): Person => ({ sub: n, email: `${n}@example.test`, email_verified: true, name: n });
  const owner: Person = { sub: "owner", email: OWNER, email_verified: true, name: "Owner" };

  it("lets the owner invite anyone, and a school's admin invite into their school", async () => {
    const hill = await school("Hill");
    const dale = await school("Dale");
    const boss = await signedIn(owner);
    expect((await me(boss))!.user.owner).toBe(true);
    const admin = await signedIn(person("admin"), hill, true);
    const plain = await signedIn(person("plain"), hill);

    const made = await boss.post("/api/invitations", { email: "New@Example.test", organizationId: null });
    expect(made.status).toBe(201);
    expect(made.json).toMatchObject({ email: "new@example.test", organizationId: null, admin: false });
    const { expiresAt } = made.json as { expiresAt: number };
    expect(Math.round((expiresAt - Date.now()) / DAY)).toBe(14);
    const theirs = await admin.post("/api/invitations", { email: "aide@example.test", organizationId: hill });
    expect(theirs.status).toBe(201);
    const newcomer = browser();
    await newcomer.signIn(provider, { sub: "n", email: "aide@example.test", email_verified: true, name: "Aide" });
    expect((await me(newcomer))!.organizations).toMatchObject([{ id: hill, admin: false }]);

    // Everyone else is answered as for a school that doesn't exist.
    const answers = [
      await plain.post("/api/invitations", { email: "x@example.test", organizationId: hill }),
      await admin.post("/api/invitations", { email: "x@example.test", organizationId: dale }),
      await admin.post("/api/invitations", { email: "x@example.test", organizationId: null }),
      await admin.post("/api/invitations", { email: "x@example.test", organizationId: newId() }),
      await plain.get(`/api/invitations?organization=${hill}`),
      await admin.get(`/api/invitations?organization=${dale}`),
      await admin.get("/api/invitations"),
    ];
    for (const answer of answers) expect([answer.status, answer.text]).toEqual([404, '{"error":{"code":"not_found"}}']);
    expect((await browser().get("/api/invitations")).status).toBe(401);
  });

  it("lists what is waiting, replaces an older invitation and withdraws one", async () => {
    const boss = await signedIn(owner);
    const first = await boss.post("/api/invitations", { email: "new@example.test", organizationId: null });
    const second = await boss.post("/api/invitations", { email: "new@example.test", organizationId: null });
    const listed = async () =>
      ((await boss.get("/api/invitations")).json as { invitations: { id: string }[] }).invitations;
    expect((await listed()).map((i) => i.id)).toEqual([(second.json as { id: string }).id]);
    const plain = await signedIn(person("plain"), await school());
    for (const id of [(second.json as { id: string }).id, newId()]) {
      const answer = await plain.post(`/api/invitations/${id}/withdraw`);
      expect([answer.status, answer.text]).toEqual([404, '{"error":{"code":"not_found"}}']);
    }
    expect((await listed()).length).toBe(1);
    expect((await boss.post(`/api/invitations/${(second.json as { id: string }).id}/withdraw`)).status).toBe(200);
    expect(await listed()).toEqual([]);
    expect(first.status).toBe(201);
    const late = browser();
    expect(await late.signIn(provider, { sub: "l", email: "new@example.test", email_verified: true })).toBe(
      "/?sign-in=not-invited",
    );
  });

  it("forgets an invitation's address once it is used, withdrawn or out of time", async () => {
    const used = await signedIn(person("used"), await school());
    const boss = await signedIn(owner);
    const made = await boss.post("/api/invitations", { email: "gone@example.test", organizationId: null });
    await boss.post(`/api/invitations/${(made.json as { id: string }).id}/withdraw`);
    await invite("late@example.test", null, { expires: -1 });
    await invite("waiting@example.test");
    await deleteExpired(db, Date.now());
    const { results } = await db.prepare("SELECT email FROM invitations").all<{ email: string }>();
    expect(results).toEqual([{ email: "waiting@example.test" }]);
    // The account that the invitation made goes on working.
    await used.post("/api/auth/sign-out");
    await used.signIn(provider, person("used"));
    expect((await me(used))!.user.email).toBe("used@example.test");
  });

  it("checks what is sent", async () => {
    const boss = await signedIn(owner);
    for (const body of [{}, { email: "not an address", organizationId: null }, { email: "a@b.test" }, []]) {
      expect((await boss.post("/api/invitations", body)).status).toBe(400);
    }
  });
});
