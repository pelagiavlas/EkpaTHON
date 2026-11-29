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

describe("the mascot (chapter 7)", () => {
  it("poses 1-4 are the illustrator's files as images, decorative (alt=\"\")", async () => {
    const { render } = await import("@testing-library/react");
    const { Mascot } = await import("./components/Mascot");
    const files = { idle: 1, wave: 2, encourage: 3, rest: 4 } as const;
    for (const [pose, n] of Object.entries(files)) {
      const { container, unmount } = render(<Mascot pose={pose as keyof typeof files} />);
      const img = container.querySelector("img")!;
      expect(img.getAttribute("src")).toBe(`/mascot/Mascot_Pose__${n}.svg`);
      expect(img.getAttribute("alt")).toBe("");
      expect(img.className).toContain(`pose-${pose}`);
      unmount();
    }
  });

  it("the cheering pose is inline only so its 4 stars can twinkle; hidden from screen readers, no <style>", async () => {
    const { render } = await import("@testing-library/react");
    const { Mascot } = await import("./components/Mascot");
    const { container } = render(<Mascot pose="cheer" />);
    const svg = container.querySelector("svg")!;
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.getAttribute("focusable")).toBe("false");
    expect(svg.querySelectorAll(".sb-spark path")).toHaveLength(4);
    expect(svg.querySelector("style")).toBeNull();
    expect(svg.querySelectorAll("path")).toHaveLength(10);
  });
});

describe("«Σήμερα» waves once a day", () => {
  it("waves the first time, then stands calm; a new day waves again", async () => {
    const { dailyGreeting } = await import("./components/Mascot");
    localStorage.clear();
    const day = new Date(2026, 10, 29, 9);
    expect(dailyGreeting(day)).toBe("wave");
    expect(dailyGreeting(new Date(2026, 10, 29, 18))).toBe("idle");
    expect(dailyGreeting(new Date(2026, 10, 30, 9))).toBe("wave");
  });
});

describe("the logo (chapter 8)", () => {
  it("is inline, hidden from screen readers, without the hidden bordeaux; lines and fills have their own class", async () => {
    const { render } = await import("@testing-library/react");
    const { Logo } = await import("./components/Logo");
    const { container } = render(<Logo />);
    const svg = container.querySelector("svg")!;
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(svg.getAttribute("focusable")).toBe("false");
    expect(svg.innerHTML).not.toMatch(/a53168/i);
    expect(svg.querySelector("style")).toBeNull();
    const paths = [...svg.querySelectorAll("path")];
    expect(paths.length).toBe(18);
    expect(paths.every((p) => p.classList.contains("logo-line") || p.classList.contains("logo-fill"))).toBe(true);
  });
});
