import { describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { renderApp } from "./test/render";
import { OFFLINE, fakeApi, questionRoutes } from "./test/fakeApi";

const server = vi.hoisted(() => ({ api: null as unknown }));
vi.mock("./api", async (original) => {
  const real = await original<typeof import("./api")>();
  return { ...real, get api() { return server.api; } };
});

async function openQuestion(extra: Record<string, unknown> = {}) {
  server.api = fakeApi({ ...questionRoutes, ...extra });
  const { QuestionsScreen } = await import("./screens/Questions");
  renderApp(<Routes><Route path="/sections/:id/questions" element={<QuestionsScreen />} /></Routes>, "/sections/1/questions");
  return screen.findByLabelText("Γράψε την απάντησή σου με δικά σου λόγια");
}

describe("errors are shown and linked (WCAG 3.3.1, 3.3.3)", () => {
  it("an empty answer marks the box invalid and points it to the error", async () => {
    const user = userEvent.setup();
    const box = await openQuestion();
    await user.click(screen.getByRole("button", { name: "Στείλε την απάντηση" }));
    expect(box.getAttribute("aria-invalid")).toBe("true");
    const describedBy = box.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy!)!.textContent).toContain("Γράψε την απάντησή σου");
  });

  it("a failed self-check shows an error instead of failing silently", async () => {
    const user = userEvent.setup();
    const box = await openQuestion({ "POST /attempts/9/self-check": OFFLINE });
    await user.type(box, "κάτι");
    await user.click(screen.getByRole("button", { name: "Στείλε την απάντηση" }));
    await user.click(await screen.findByRole("button", { name: "Όχι ακόμα" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Δεν βρίσκω την εφαρμογή");
  });

  it("a failed revoke shows an error and never says the access stopped", async () => {
    server.api = fakeApi({
      "GET /supporters": [{ id: 1, name: "Μαρία", token: "abc" }],
      "DELETE /supporters/1": OFFLINE,
    });
    const { SupporterScreen } = await import("./screens/Supporter");
    const user = userEvent.setup();
    renderApp(<SupporterScreen />, "/settings/supporter");
    await user.click(await screen.findByRole("button", { name: /Σταμάτα την πρόσβαση/ }));
    await user.click(screen.getByRole("button", { name: "Ναι, σταμάτα την πρόσβαση" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Δεν βρίσκω την εφαρμογή");
    await waitFor(() => expect(document.body.textContent).not.toContain("σταμάτησε"));
  });

  it("a failed strategy answer shows an error", async () => {
    server.api = fakeApi({
      ...questionRoutes,
      "GET /sections/1/questions": { ...questionRoutes["GET /sections/1/questions"], ask_strategy: true },
      "POST /attempts/9/answer": { outcome: "correct", message: "Σωστά. Το βρήκες.", key_point: "Μικραίνει.", done: true,
        proposal: null, new_milestones: [] },
      "POST /courses/1/strategy": OFFLINE,
    });
    const { QuestionsScreen } = await import("./screens/Questions");
    const user = userEvent.setup();
    renderApp(<Routes><Route path="/sections/:id/questions" element={<QuestionsScreen />} /></Routes>, "/sections/1/questions");
    await user.type(await screen.findByLabelText("Γράψε την απάντησή σου με δικά σου λόγια"), "μικραίνει");
    await user.click(screen.getByRole("button", { name: "Στείλε την απάντηση" }));
    await user.click(await screen.findByRole("button", { name: "Συνέχεια" }));
    await user.click(await screen.findByRole("button", { name: "Το παράδειγμα" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Δεν βρίσκω την εφαρμογή");
  });

  it("«Βοήθεια» is disabled and stays quiet after the 4th hint", async () => {
    let step = 0;
    const hint = () => ({ kind: "explain", step: ++step, text: `Υπόδειξη ${step}.`, action: null, section_id: null,
      paragraph: null, sentences: [], choices: [], example: null, fell_back: false });
    await openQuestion({ "POST /attempts/9/hint": hint });
    const user = userEvent.setup();
    const help = screen.getByRole("button", { name: /Βοήθεια/ });
    for (let i = 1; i <= 4; i++) {
      await user.click(help);
      await screen.findByText(`Υπόδειξη ${i}.`);
    }
    expect(help.getAttribute("aria-disabled")).toBe("true");
    await user.click(help);
    expect(step).toBe(4);
  });
});

