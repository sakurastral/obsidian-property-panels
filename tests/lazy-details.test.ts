import { describe, expect, it } from "vitest";
import { renderLazyDetailsContent } from "../src/settings/lazy-details";

class FakeDetails extends EventTarget {
  open = false;
}

describe("lazy settings details", () => {
  it("does not render collapsed content until the details opens", () => {
    const details = new FakeDetails();
    let renders = 0;

    renderLazyDetailsContent(details as unknown as HTMLDetailsElement, false, () => { renders += 1; });

    expect(renders).toBe(0);
    details.open = true;
    details.dispatchEvent(new Event("toggle"));
    expect(renders).toBe(1);
  });

  it("renders initially open content immediately and only once", () => {
    const details = new FakeDetails();
    let renders = 0;

    renderLazyDetailsContent(details as unknown as HTMLDetailsElement, true, () => { renders += 1; });
    details.dispatchEvent(new Event("toggle"));
    details.open = false;
    details.dispatchEvent(new Event("toggle"));
    details.open = true;
    details.dispatchEvent(new Event("toggle"));

    expect(renders).toBe(1);
  });
});
