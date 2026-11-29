// The new UI (docs/ui-redesign.md). Only what the eye cannot check: classes, markup, roles.
import { describe, expect, it } from "vitest";
import { applySettings, deviceDefaults } from "./settings";

describe("letters 2× (chapter 5)", () => {
  it("large letters put one class on the page, so the layout can stack", () => {
    applySettings({ ...deviceDefaults(), fontScale: 2 });
    expect(document.documentElement.classList.contains("large-letters")).toBe(true);
    applySettings({ ...deviceDefaults(), fontScale: 1.25 });
    expect(document.documentElement.classList.contains("large-letters")).toBe(false);
    applySettings({ ...deviceDefaults(), fontScale: 1.5 });
    expect(document.documentElement.classList.contains("large-letters")).toBe(true);
  });
});
