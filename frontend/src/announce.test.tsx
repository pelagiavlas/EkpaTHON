import { describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Announcer, announce } from "./announce";
import { Notice } from "./components/common";
import { renderApp, liveRegion } from "./test/render";

vi.mock("./api", () => ({
  api: {
    get: vi.fn(async (path: string) =>
      path === "/supporters" ? [{ id: 1, name: "Μαρία", token: "abc" }] : { onboarded: true, readAloud: false, autoRead: false }),
    put: vi.fn(async () => ({})),
    post: vi.fn(async () => ({})),
    del: vi.fn(async () => undefined),
  },
  errorText: (e: unknown) => String(e),
}));

describe("status messages (WCAG 4.1.3)", () => {
  it("the live region is on the page before any message, and is polite", () => {
    render(<Announcer />);
    const region = liveRegion();
    expect(region.getAttribute("role")).toBe("status");
    expect(region.textContent).toBe("");
  });

  it("announcing the same text twice clears the region in between, so it is read again", async () => {
    render(<Announcer />);
    act(() => announce("Ο σύνδεσμος αντιγράφηκε."));
    await waitFor(() => expect(liveRegion().textContent).toBe("Ο σύνδεσμος αντιγράφηκε."));
    act(() => announce("Ο σύνδεσμος αντιγράφηκε."));
    expect(liveRegion().textContent).toBe("");
    await waitFor(() => expect(liveRegion().textContent).toBe("Ο σύνδεσμος αντιγράφηκε."));
  });

  it("a live success Notice speaks through the live region, not a role=status that appears with its text", async () => {
    render(<><Announcer /><Notice tone="success" live><p>Αποθηκεύτηκε.</p></Notice></>);
    await waitFor(() => expect(liveRegion().textContent).toBe("Αποθηκεύτηκε."));
    expect(document.querySelector(".notice")!.closest("[role=status]")).toBeNull();
  });

  it("errors stay role=alert", () => {
    render(<Notice tone="error" live><p>Κάτι δεν πήγε καλά.</p></Notice>);
    expect(screen.getByRole("alert").textContent).toContain("Κάτι δεν πήγε καλά.");
  });

  it("copying a supporter link twice is announced both times", async () => {
    const { SupporterScreen } = await import("./screens/Supporter");
    const user = userEvent.setup();
    renderApp(<SupporterScreen />, "/settings/supporter");
    const copy = await screen.findByRole("button", { name: /Αντίγραψε τον σύνδεσμο/ });
    await user.click(copy);
    await waitFor(() => expect(liveRegion().textContent).toBe("Ο σύνδεσμος αντιγράφηκε."));
    await user.click(copy);
    expect(liveRegion().textContent).toBe("");
    await waitFor(() => expect(liveRegion().textContent).toBe("Ο σύνδεσμος αντιγράφηκε."));
  });

  it("choosing a PDF is announced with its name", async () => {
    const { UploadScreen } = await import("./screens/Upload");
    const user = userEvent.setup();
    renderApp(<UploadScreen />, "/courses/1/upload");
    const file = new File(["%PDF"], "kefalaio-3.pdf", { type: "application/pdf" });
    await user.upload(document.getElementById("pdf") as HTMLInputElement, file);
    await waitFor(() => expect(liveRegion().textContent).toBe("Διάλεξες: kefalaio-3.pdf"));
  });
});
