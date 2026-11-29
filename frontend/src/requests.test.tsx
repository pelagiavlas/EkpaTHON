// The changes of 29 November: wrong answers, breaks, stopping for the day, the menu, help, dates,
// courses from eClass, and the simpler progress pages.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, Route, Routes, useLocation } from "react-router-dom";
import { renderApp } from "./test/render";
import { fakeApi, questionRoutes } from "./test/fakeApi";
import { fullDate } from "./dates";
import { Screen } from "./components/Screen";

const server = vi.hoisted(() => ({ api: null as unknown }));
vi.mock("./api", async (original) => {
  const real = await original<typeof import("./api")>();
  return { ...real, get api() { return server.api; } };
});

const NEARLY = "Σχεδόν το βρήκες! Ήσουν τόσο κοντά. Δοκίμασε ξανά.";
const NEVER_MIND = "Δεν πειράζει! Κάθε προσπάθεια σε βοηθάει να το καταλάβεις καλύτερα.";
const wrong = (message: string, offer_help: boolean) => ({
  outcome: "try_again", message, key_point: null, done: false, new_milestones: [], offer_help,
});
const hint = (step: number) => ({
  kind: "explain", step, text: `Υπόδειξη ${step}.`, action: null, section_id: null,
  paragraph: null, sentences: [], choices: [], example: null, fell_back: false,
});

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

afterEach(() => vi.useRealTimers());

describe("dates: day, date, month, year", () => {
  it("says the whole date", () => {
    expect(fullDate("2026-11-29")).toBe("Κυριακή 29 Νοεμβρίου 2026");
    expect(fullDate(new Date(2026, 11, 1, 18, 30))).toBe("Τρίτη 1 Δεκεμβρίου 2026");
  });
});

describe("a wrong answer: kind words, and help only after it", () => {
  async function openQuestion(answers: unknown[]) {
    let n = 0;
    server.api = fakeApi({
      ...questionRoutes,
      "POST /attempts/9/answer": () => answers[Math.min(n++, answers.length - 1)],
      "POST /attempts/9/hint": (() => { let s = 0; return () => hint(++s); })(),
    });
    const { QuestionsScreen } = await import("./screens/Questions");
    renderApp(<Routes><Route path="/sections/:id/questions" element={<QuestionsScreen />} /></Routes>, "/sections/1/questions");
    return screen.findByLabelText("Γράψε την απάντησή σου με δικά σου λόγια");
  }

  it("no «Βοήθεια», no «Δείξε μου την εξήγηση», no «Κάτι δεν μου φαίνεται σωστό» before trying", async () => {
    await openQuestion([wrong(NEARLY, false)]);
    expect(screen.queryByRole("button", { name: /Βοήθεια/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Πάμε να το δούμε μαζί" })).toBeNull();
    expect(screen.queryByText("Κάτι δεν μου φαίνεται σωστό")).toBeNull();
  });

  it("the first wrong answer says «Σχεδόν το βρήκες!»; a later one «Δεν πειράζει!» with «Πάμε να το δούμε μαζί»", async () => {
    const user = userEvent.setup();
    const box = await openQuestion([wrong(NEARLY, false), wrong(NEVER_MIND, true)]);
    await user.type(box, "κάτι");
    await user.click(screen.getByRole("button", { name: "Στείλε την απάντηση" }));
    expect(await screen.findByText(NEARLY)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Πάμε να το δούμε μαζί" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Στείλε την απάντηση" }));
    expect(await screen.findByText(NEVER_MIND)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Πάμε να το δούμε μαζί" }));
    expect(await screen.findByText("Υπόδειξη 1.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Δείξε μου την εξήγηση/ })).toBeNull();
  });

  it("«Πάμε να το δούμε μαζί» goes away after the 4th hint", async () => {
    const user = userEvent.setup();
    const box = await openQuestion([wrong(NEVER_MIND, true)]);
    await user.type(box, "κάτι");
    await user.click(screen.getByRole("button", { name: "Στείλε την απάντηση" }));
    for (let i = 1; i <= 4; i++) {
      await user.click(await screen.findByRole("button", { name: "Πάμε να το δούμε μαζί" }));
      await screen.findByText(`Υπόδειξη ${i}.`);
    }
    expect(screen.queryByRole("button", { name: "Πάμε να το δούμε μαζί" })).toBeNull();
  });
});

describe("the study screen", () => {
  it("says «Έξυπνο κείμενο» and keeps only «Ρώτα κάποιον για αυτή την ενότητα»", async () => {
    server.api = fakeApi(questionRoutes);
    const { StudyScreen } = await import("./screens/Study");
    renderApp(<Routes><Route path="/sections/:id" element={<StudyScreen />} /></Routes>, "/sections/1");
    expect(await screen.findByRole("button", { name: /Έξυπνο κείμενο/ })).toBeTruthy();
    expect(screen.queryByText(/Εύκολο κείμενο/)).toBeNull();
    expect(screen.queryByText("Δεν ξέρω αυτή τη λέξη")).toBeNull();
    expect(screen.queryByText("Κάτι δεν μου φαίνεται σωστό")).toBeNull();
    expect(screen.getByRole("link", { name: "Ρώτα κάποιον για αυτή την ενότητα" })).toBeTruthy();
  });

  it("never offers to choose the way of studying, and explains a change made by itself", async () => {
    const study = questionRoutes["GET /sections/1/study"];
    const message = "Σήμερα το Έξυπνο κείμενο έχει μεγαλύτερα κομμάτια, γιατί την προηγούμενη φορά τα κατάφερες με λίγη βοήθεια.";
    server.api = fakeApi({ ...questionRoutes, "GET /sections/1/study": {
      ...study, support: { ...study.support, change: { reason: "rules_up", from_level: 1, to_level: 2, message } } } });
    const { StudyScreen } = await import("./screens/Study");
    renderApp(<Routes><Route path="/sections/:id" element={<StudyScreen />} /></Routes>, "/sections/1");
    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.queryByText(/Άλλαξε τρόπο μελέτης/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Ναι, ας δοκιμάσω/ })).toBeNull();
  });

  it("«Χρειάζομαι διάλειμμα!» offers 5, 10 or 15 minutes and says the progress is saved", async () => {
    server.api = fakeApi(questionRoutes);
    const { StudyScreen } = await import("./screens/Study");
    const user = userEvent.setup();
    renderApp(<Routes><Route path="/sections/:id" element={<StudyScreen />} /></Routes>, "/sections/1");
    await user.click(await screen.findByRole("button", { name: "Χρειάζομαι διάλειμμα!" }));
    const dialog = screen.getByRole("dialog", { name: "Χρειάζομαι διάλειμμα!" });
    expect(within(dialog).getByText("Πάρε μια ανάσα! Σε περιμένω! Όλη η πρόοδός σου έχει αποθηκευτεί με ασφάλεια.")).toBeTruthy();
    const minutes = within(dialog).getAllByRole("button").map((b) => b.textContent?.trim()).filter((t) => /λεπτά$/.test(t ?? ""));
    expect(minutes).toEqual(["5 λεπτά", "10 λεπτά", "15 λεπτά"]);
    await user.click(within(dialog).getByRole("button", { name: "5 λεπτά" }));
    expect(within(dialog).getByText(/Το διάλειμμα τελειώνει στις/)).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: "Συνέχισε τη μελέτη" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("«Σταματάω για σήμερα» praises the day, says the time and what was done, and gives a tip", async () => {
    server.api = fakeApi({ ...questionRoutes, "GET /today/summary": { minutes: 25, questions: 7, sections: 2 } });
    const { StudyScreen } = await import("./screens/Study");
    const user = userEvent.setup();
    renderApp(<Routes><Route path="/sections/:id" element={<StudyScreen />} /><Route path="/" element={<Where />} /></Routes>, "/sections/1");
    await user.click(await screen.findByRole("button", { name: "Σταματάω για σήμερα" }));
    const dialog = await screen.findByRole("dialog", { name: "Φοβερή δουλειά για σήμερα!" });
    const text = dialog.textContent ?? "";
    expect(text).toContain("Μπράβο σου! Ολοκλήρωσες τη σημερινή σου προσπάθεια, εσύ ορίζεις το πρόγραμμά σου!");
    expect(await within(dialog).findByText(/25 λεπτά/)).toBeTruthy();
    expect(text).toMatch(/2 ενότητες/);
    expect(within(dialog).getByText(/7 ερωτήσεις/)).toBeTruthy();
    expect(text).toContain("Πιες νερό, πήγαινε μια όμορφη βόλτα και χαμογέλα!");
  });
});

describe("the menu and «Μίλα με κάποιον»", () => {
  it("«Μίλα με κάποιον» is in the bottom menu, not at the end of every page", async () => {
    server.api = fakeApi({});
    renderApp(<Screen title="Δείγμα">x</Screen>);
    const menu = screen.getByRole("navigation", { name: "Κύριο μενού" });
    expect(within(menu).getByRole("link", { name: "Μίλα με κάποιον" }).getAttribute("href")).toBe("/help");
    expect(screen.queryByRole("link", { name: "Χρειάζομαι να μιλήσω με κάποιον" })).toBeNull();
  });

  it("a contact with a phone has a «Κάλεσε» button, and 112 is there, calm, at the end", async () => {
    server.api = fakeApi({
      "GET /help": { contacts: [{ name: "Υπηρεσία Ψυχολογικής Συμβουλευτικής ΕΚΠΑ",
        about: "Αν νιώθεις άγχος ή πίεση. Δωρεάν και εμπιστευτικά.", phone: "210 000 0000", email: null, url: null }],
      supporters: [] },
    });
    const { HelpScreen } = await import("./screens/Feedback");
    renderApp(<HelpScreen />, "/help");
    const call = await screen.findByRole("link", { name: /^Κάλεσε/ });
    expect(call.getAttribute("href")).toBe("tel:2100000000");
    expect(screen.getByText(/Η εφαρμογή δεν ειδοποιεί κανέναν/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "κάλεσε το 112" }).getAttribute("href")).toBe("tel:112");
  });
});

describe("courses", () => {
  it("«Πίσω» from a course opened on «Σήμερα» goes back to «Σήμερα»", async () => {
    server.api = fakeApi({ "GET /courses/1": { id: 1, name: "Στατιστική", icon: "chart", chapters: 0, from_eclass: false },
      "GET /courses/1/documents": [] });
    const { CourseScreen } = await import("./screens/Course");
    const user = userEvent.setup();
    renderApp(
      <Routes>
        <Route path="/" element={<><Where /><Link to="/courses/1" state={{ from: "/" }}>Δες το μάθημα</Link></>} />
        <Route path="/courses/:id" element={<CourseScreen />} />
        <Route path="/courses" element={<Where />} />
      </Routes>, "/");
    await user.click(screen.getByRole("link", { name: "Δες το μάθημα" }));
    await screen.findByRole("heading", { level: 1, name: "Στατιστική" });
    await user.click(screen.getByRole("button", { name: "Πίσω" }));
    expect(screen.getByTestId("where").textContent).toBe("/");
  });

  it("removing a course is on «Τα μαθήματά μου», not inside each course", async () => {
    server.api = fakeApi({
      "GET /courses": [{ id: 1, name: "Στατιστική", icon: "chart", chapters: 1, from_eclass: true, studied: 0, with_material: 0 }],
      "GET /courses/1": { id: 1, name: "Στατιστική", icon: "chart", chapters: 0, from_eclass: false },
      "GET /courses/1/documents": [],
    });
    const { Courses } = await import("./screens/Courses");
    const { CourseScreen } = await import("./screens/Course");
    const first = renderApp(<Courses />, "/courses");
    expect(await screen.findByRole("link", { name: "Αφαίρεση μαθήματος" })).toBeTruthy();
    first.unmount();
    renderApp(<Routes><Route path="/courses/:id" element={<CourseScreen />} /></Routes>, "/courses/1");
    await screen.findByRole("heading", { level: 1, name: "Στατιστική" });
    expect(screen.queryByText(/Σβήσε το μάθημα/)).toBeNull();
    expect(screen.queryByText("Πού είναι η διδασκαλία")).toBeNull();
  });

  it("new courses come from a list of eClass courses, each with a symbol the student picks", async () => {
    let sent: unknown = null;
    server.api = fakeApi({
      "GET /ekpa/courses": [
        { ekpa_id: "stat101", name: "Στατιστική", icon: "chart", added: true, course_id: 1 },
        { ekpa_id: "ped105", name: "Εισαγωγή στην Παιδαγωγική", icon: "book", added: false, course_id: null },
      ],
      "POST /ekpa/courses": (body: unknown) => { sent = body; return []; },
    });
    const { NewCourse } = await import("./screens/Courses");
    const user = userEvent.setup();
    renderApp(<Routes><Route path="/courses/new" element={<NewCourse />} /><Route path="/courses" element={<Where />} /></Routes>, "/courses/new");
    expect(await screen.findByText("Είναι ήδη στην εφαρμογή")).toBeTruthy();
    expect(screen.queryByLabelText("Πώς λέγεται το μάθημα;")).toBeNull();
    await user.click(screen.getByRole("checkbox", { name: "Εισαγωγή στην Παιδαγωγική" }));
    const symbols = screen.getByRole("group", { name: "Σύμβολο για «Εισαγωγή στην Παιδαγωγική»" });
    await user.click(within(symbols).getByRole("radio", { name: "Επιστήμη" }));
    await user.click(screen.getByRole("button", { name: "Πρόσθεσε τα μαθήματα" }));
    expect(sent).toEqual({ courses: [{ ekpa_id: "ped105", icon: "flask" }] });
    expect(await screen.findByTestId("where")).toBeTruthy();
  });
});

describe("onboarding with a trusted person", () => {
  it("has no sample sentence and says simply what the person will see", async () => {
    server.api = fakeApi({});
    const { SetupTogether } = await import("./screens/SetupTogether");
    const user = userEvent.setup();
    renderApp(<SetupTogether />, "/setup-together");
    await user.click(await screen.findByRole("button", { name: "Ξεκίνα" }));
    for (let i = 0; i < 3; i++) {
      expect(document.body.textContent).not.toContain("Ρωτάμε λίγους ανθρώπους");
      await user.click(screen.getByRole("button", { name: "Συνέχεια" }));
    }
    expect(await screen.findByRole("heading", { level: 1, name: "Θες ένας άνθρωπος να βλέπει την πρόοδό σου;" })).toBeTruthy();
    expect(screen.getByText("Θα βλέπει μόνο τις λέξεις που ζητάς και τις ερωτήσεις σου, για να μπορεί να τα ελέγξει και να σου απαντήσει.")).toBeTruthy();
  });
});

describe("asking someone about a section", () => {
  it("offers common questions that fill in the question", async () => {
    server.api = fakeApi({ "GET /sections/1/study": questionRoutes["GET /sections/1/study"] });
    const { NewThreadScreen } = await import("./screens/Forum");
    const user = userEvent.setup();
    renderApp(<Routes><Route path="/forum/new" element={<NewThreadScreen />} /></Routes>, "/forum/new?section=1");
    const common = await screen.findByRole("group", { name: "Συχνές ερωτήσεις" });
    await user.click(within(common).getByRole("radio", { name: "Δεν καταλαβαίνω μια λέξη" }));
    expect((screen.getByLabelText("Τι θέλεις να ρωτήσεις; (σύντομα)") as HTMLInputElement).value).toBe("Δεν καταλαβαίνω μια λέξη");
  });
});

describe("progress", () => {
  const overview = {
    simulated: false, message: "Σε όλα τα μαθήματα, αυτή την εβδομάδα χρειάστηκες περίπου τη μισή βοήθεια από την προηγούμενη.",
    courses: [{ id: 1, name: "Στατιστική", icon: "chart", message: "Σε αυτό το μάθημα, κάτι.", concepts_known: 1, concepts_total: 4 }],
    milestones: [{ key: "first_exam", text: "Πρώτη εξάσκηση.", created_at: "2026-11-20T10:00:00" }],
  };
  const details = {
    id: 1, name: "Στατιστική", icon: "chart", simulated: false, message: "Αυτή την εβδομάδα χρειάστηκες λίγο λιγότερη βοήθεια από την προηγούμενη.",
    days: ["2026-11-15", "2026-11-20", "2026-11-25", "2026-11-27"].map((day, i) => ({ day, questions: 4, hints_per_question: [3, 2, 1, 0.1][i] })),
    enough_days: true, concepts: [],
    chapters: [{ title: "Κεφάλαιο 3", sections: [{ id: 1, label: "3.1 Δείγμα", level: 2, level_name: "x", started: true }] }],
    level_history: [{ at: "2026-11-25T21:00:00", section: "3.1 Δείγμα", from_level: 1, to_level: 2 }],
  };

  it("the overview: the sentence as a bubble, no milestone box, each card only its title and button", async () => {
    server.api = fakeApi({ "GET /progress": overview });
    const { ProgressScreen } = await import("./screens/Progress");
    renderApp(<ProgressScreen />, "/progress");
    const bubble = await screen.findByText(overview.message);
    expect(bubble.closest(".bubble")).toBeTruthy();
    expect(screen.queryByText("Το πιο πρόσφατο ορόσημο")).toBeNull();
    const card = screen.getByRole("region", { name: "Στατιστική" });
    expect(within(card).queryByText(/κάτι/)).toBeNull();
    expect(within(card).queryByText(/έννοιες/)).toBeNull();
    expect(within(card).getByRole("link", { name: "Δες λεπτομέρειες για το μάθημα Στατιστική" })).toBeTruthy();
  });

  it("the details: «ενώ», a visible table button, no levels per section, «Πορεία μελέτης» without support words", async () => {
    server.api = fakeApi({ "GET /progress/1": details });
    const { CourseProgressScreen } = await import("./screens/Progress");
    renderApp(<Routes><Route path="/progress/:id" element={<CourseProgressScreen />} /></Routes>, "/progress/1");
    await screen.findByRole("heading", { level: 1, name: "Στατιστική" });
    expect(screen.getByText(/κάθε ερώτηση, ενώ την Παρασκευή 27 Νοεμβρίου 2026:/)).toBeTruthy();
    expect(screen.getByText("Δες τα νούμερα σε πίνακα").closest("summary")?.className).toContain("btn");
    expect(screen.queryByText("Τρόπος μελέτης σε κάθε ενότητα")).toBeNull();
    const course = screen.getByText("Πορεία μελέτης");
    expect(course.closest("summary")?.className).toContain("btn");
    await userEvent.setup().click(course);
    const history = course.closest("details")!.textContent ?? "";
    expect(history).not.toMatch(/υποστήριξη|καθοδήγηση|Αυτοκατευθυνόμενη/);
    expect(history).toContain("Τετάρτη 25 Νοεμβρίου 2026");
  });
});

describe("the next class on «Σήμερα»", () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  it("says the room, the building, the floor, and how to get in", async () => {
    server.api = fakeApi({
      "GET /today": {
        now: "2026-11-29T09:00:00", demo: false, simulated_eclass: true, before: null, after: null, new_material: [],
        next_class: { course_id: 1, course_name: "Στατιστική", day: "2026-11-29", weekday: "Κυριακή", is_today: true,
          start: "11:00", end: "13:00", room: "Αίθουσα 3", building: "Κτίριο Β", floor: "1ος όροφος",
          access: ["elevator", "stairs"], phase: "before" },
      },
      "GET /notifications": [],
    });
    const { TodayScreen } = await import("./screens/Today");
    renderApp(<TodayScreen />, "/");
    const card = await screen.findByRole("region", { name: "Επόμενο μάθημα" });
    await act(async () => undefined);
    expect(within(card).getByText(/Αίθουσα 3/)).toBeTruthy();
    expect(within(card).getByText(/Κτίριο Β/)).toBeTruthy();
    expect(within(card).getByText(/1ος όροφος/)).toBeTruthy();
    const bubbles = within(card).getAllByText(/^(Ασανσέρ|Σκάλες|Χωρίς σκαλοπάτια|Ράμπα)$/).map((b) => b.textContent);
    expect(bubbles).toEqual(["Ασανσέρ", "Σκάλες"]);
  });
});

describe("three ways to study", () => {
  it("«Από το πρωτότυπο» is gone from the choice; the text is called «Έξυπνο κείμενο»", async () => {
    const { LevelChoice } = await import("./screens/Course");
    const { LEVELS } = await import("./components/common");
    server.api = fakeApi({});
    renderApp(<LevelChoice value={1} onChange={() => undefined} />);
    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(3);
    expect(document.body.textContent).not.toContain("Από το πρωτότυπο");
    expect(Object.keys(LEVELS)).toEqual(["1", "2", "4"]);
    expect(Object.values(LEVELS).map((l) => l.description).join(" ")).not.toContain("Εύκολο");
  });
});
