// The access log's table is rebuilt to take new actions (migration 0014): every row must come through as it was.
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { expect, it } from "vitest";

const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");
const folder = path.resolve(import.meta.dirname, "../migrations");

it("keeps every line of the access log, column for column", () => {
  const db = new DatabaseSync(":memory:");
  const files = readdirSync(folder).sort();
  const at = files.findIndex((f) => f.startsWith("0014_"));
  const apply = (file: string) => db.exec(readFileSync(path.join(folder, file), "utf8"));
  files.slice(0, at).forEach(apply);
  db.exec("INSERT INTO organizations (id, kind, name, created_at) VALUES ('oooooooooooooooooooooo', 'school', 'S', 0)");
  const add = db.prepare("INSERT INTO access_log VALUES (?, 'oooooooooooooooooooooo', ?, ?, ?, ?, ?, ?, ?)");
  add.run("a".repeat(22), "class-1", "staff", "user-1", "open_work", "student", "student-1", 1);
  add.run("b".repeat(22), null, "system", null, "delete", "class", null, 2);
  add.run("c".repeat(22), null, "staff", "user-1", "export_goals", "student", "student-1", 3);
  const read = () => db.prepare("SELECT * FROM access_log ORDER BY id").all();
  const before = read();
  files.slice(at).forEach(apply);
  expect(JSON.stringify(read())).toBe(JSON.stringify(before));
  db.close();
});
