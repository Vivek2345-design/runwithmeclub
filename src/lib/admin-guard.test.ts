import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// A new admin page or action that forgets its permission check would be open to every staff role, or to anyone who
// can send the request. The layout's own check does not protect actions or downloads, so each file is read here.
const ADMIN = join(__dirname, "..", "app", "(admin)");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}
const all = files(ADMIN).map((path) => ({ name: relative(ADMIN, path), source: readFileSync(path, "utf8") }));

/** The source of each exported function, from its declaration to the next top-level export. */
function exported(source: string) {
  return source
    .split(/^(?=export )/m)
    .map((chunk) => ({ name: /^export (?:default )?(?:async )?function (\w+)/.exec(chunk)?.[1], body: chunk }))
    .filter((f): f is { name: string; body: string } => Boolean(f.name));
}

describe("the admin area", () => {
  const pages = all.filter((f) => f.name.endsWith("page.tsx"));
  const actions = all.filter((f) => f.source.startsWith('"use server"'));
  const routes = all.filter((f) => f.name.endsWith("route.ts"));

  it("has the files this test expects to check", () => {
    expect(pages.length).toBeGreaterThan(10);
    expect(actions.length).toBeGreaterThan(2);
    expect(routes.length).toBeGreaterThan(2);
  });

  it.each(pages)("$name checks a permission before showing anything", ({ source }) => {
    const page = exported(source).find((f) => f.body.startsWith("export default"));
    expect(page?.body).toMatch(/await (requirePermission\("[a-z.]+"\)|requireAdmin\(\))/);
  });

  it.each(actions)("$name checks a permission in every action", ({ source }) => {
    // Every export has to be a plain function, or this test cannot see it.
    expect(source).not.toMatch(/^export (const|let|default|\{)/m);
    const open = exported(source).filter((f) => !/await (requirePermission\("[a-z.]+"\)|requireAdmin\(\))/.test(f.body)).map((f) => f.name);
    expect(open).toEqual([]);
  });

  it.each(routes)("$name checks a permission before sending a download", ({ source }) => {
    const handlers = exported(source);
    expect(handlers.length).toBeGreaterThan(0);
    for (const handler of handlers) expect(handler.body).toMatch(/await apiUser\("[a-z.]+"\)/);
  });
});
