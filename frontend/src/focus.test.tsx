import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { renderApp } from "./test/render";
import { fakeApi, questionRoutes } from "./test/fakeApi";

const server = vi.hoisted(() => ({ api: null as unknown }));
vi.mock("./api", async (original) => {
  const real = await original<typeof import("./api")>();
  return { ...real, get api() { return server.api; } };
});

const openSectionHint = {
  kind: "explain", step: 1, text: "Η απάντηση είναι στην ενότητα.", action: "open_section", section_id: 1,
  paragraph: null, sentences: [], choices: [], example: null, fell_back: false,
};

describe("focus never falls to the top of the page (WCAG 2.4.3)", () => {
  it("opening the section from a hint moves focus to the section's heading; closing it returns to the button", async () => {
    server.api = fakeApi({ ...questionRoutes, "POST /attempts/9/hint": openSectionHint });
    const { QuestionsScreen } = await import("./screens/Questions");
    const user = userEvent.setup();
    renderApp(<Routes><Route path="/sections/:id/questions" element={<QuestionsScreen />} /></Routes>, "/sections/1/questions");
    await screen.findByLabelText("Γράψε την απάντησή σου με δικά σου λόγια");
    await user.click(screen.getByRole("button", { name: /Βοήθεια/ }));
    await user.click(await screen.findByRole("button", { name: "Άνοιξε την ενότητα" }));
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 2, name: "Η επίδραση του μεγέθους" }));
    await user.click(screen.getByRole("button", { name: "Κλείσε την ενότητα" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Άνοιξε την ενότητα" }));
  });

  it("«Ανέβασε» stays focusable while the PDF is read (aria-disabled, not disabled)", async () => {
    server.api = fakeApi({ "POST /courses/1/documents": () => new Promise(() => undefined) });
    const { UploadScreen } = await import("./screens/Upload");
    const user = userEvent.setup();
    renderApp(<Routes><Route path="/courses/:id/upload" element={<UploadScreen />} /></Routes>, "/courses/1/upload");
    await user.upload(document.getElementById("pdf") as HTMLInputElement, new File(["%PDF"], "a.pdf", { type: "application/pdf" }));
    const send = screen.getByRole("button", { name: "Ανέβασε" });
    await user.click(send);
    await screen.findByText(/Το PDF διαβάζεται/, { selector: "p" });
    expect(send.hasAttribute("disabled")).toBe(false);
    expect(send.getAttribute("aria-disabled")).toBe("true");
    expect(document.activeElement).toBe(send);
  });

  it("«Αποθήκευση» of a new course stays focusable while saving", async () => {
    server.api = fakeApi({ "POST /courses": () => new Promise(() => undefined) });
    const { NewCourse } = await import("./screens/Courses");
    const user = userEvent.setup();
    renderApp(<NewCourse />, "/courses/new");
    await user.type(screen.getByLabelText("Πώς λέγεται το μάθημα;"), "Στατιστική");
    await user.click(screen.getByRole("button", { name: "Αποθήκευση" }));
    const save = await screen.findByRole("button", { name: /Αποθηκεύεται/ });
    expect(save.hasAttribute("disabled")).toBe(false);
    expect(save.getAttribute("aria-disabled")).toBe("true");
    expect(document.activeElement).toBe(save);
  });
});
