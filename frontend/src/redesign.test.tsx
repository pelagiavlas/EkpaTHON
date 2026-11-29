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

describe("the bottom menu (chapter 6.1)", () => {
  it("is a list of 5 options, always in the same order, each with a word; «Μίλα με κάποιον» last", async () => {
    const { renderApp } = await import("./test/render");
    const { Screen } = await import("./components/Screen");
    const { screen, within } = await import("@testing-library/react");
    renderApp(<Screen title="Δείγμα">x</Screen>, "/progress");
    const menu = screen.getByRole("navigation", { name: "Κύριο μενού" });
    const items = within(menu).getAllByRole("listitem");
    expect(items.map((li) => li.querySelector(".nav-word")?.textContent)).toEqual(
      ["Σήμερα", "Μαθήματα", "Πρόοδος", "Ρυθμίσεις", "Μίλα με κάποιον"]);
    const current = within(menu).getByRole("link", { name: "Πρόοδος" });
    expect(current.getAttribute("aria-current")).toBe("page");
    expect(current.querySelector(".nav-pill svg")).toBeTruthy();
  });
});
