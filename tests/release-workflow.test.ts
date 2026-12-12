import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";

interface Step { name?: string; run?: string; "continue-on-error"?: boolean; if?: string }
interface Workflow { jobs: { build: { steps: Step[] } } }
const steps = (name: string) => (parse(readFileSync(new URL(`../.github/workflows/${name}.yml`, import.meta.url), "utf8")) as Workflow).jobs.build.steps;
const commands = ["npm ci", "npm run lint", "npm test", "npm run build"];

describe("CI and release checks", () => {
  it("runs installation, lint, tests and build in the Node matrix", () => {
    const checks = steps("lint").filter(step => step.run);
    expect(checks.map(step => step.run)).toEqual(commands);
    checks.forEach(step => { expect(step["continue-on-error"]).toBeUndefined(); expect(step.if).toBeUndefined(); });
  });
  it("requires all checks before attesting or creating a release", () => {
    const release = steps("release");
    const boundary = release.findIndex(step => step.name === "Attest build provenance");
    const create = release.findIndex(step => step.name === "Create release");
    expect(boundary).toBeGreaterThan(0); expect(create).toBeGreaterThan(boundary);
    expect(release[create]?.run).toContain('--notes-file "$notes"');
    const checks = release.slice(0, boundary).filter(step => commands.includes(step.run ?? ""));
    expect(checks.map(step => step.run)).toEqual(commands);
    checks.forEach(step => { expect(step["continue-on-error"]).toBeUndefined(); expect(step.if).toBeUndefined(); });
  });
});
