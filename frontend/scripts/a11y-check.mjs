// Accessibility check with axe-core on every screen of the demo flow, at every support level.
// Needs the backend running with demo data (python -m scripts.seed_demo --reset) and a built frontend.
//
//   node scripts/a11y-check.mjs [base-url] [screenshot-dir]
//   default base-url: http://127.0.0.1:8000
//
// Checks WCAG 2.0/2.1/2.2 A+AA, the AAA rules axe knows (e.g. 7:1 contrast) and best practices,
// on a phone and a laptop screen, in the normal and the high-contrast theme.
// Also checks that the accessibility settings look exactly the same at support levels 1-4.

import { chromium } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.argv[2] ?? "http://127.0.0.1:8000";
const SHOTS = process.argv[3];
const PDF = resolve(dirname(fileURLToPath(import.meta.url)), "../../backend/demo/kefalaio-3-diastima-empistosynis.pdf");
const TAGS = ["wcag2a", "wcag2aa", "wcag2aaa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const results = [];
const problems = [];

// Requests still open per page, to explain a page that never goes quiet.
const pending = new WeakMap();
const notes = [];
function track(page) {
  if (pending.has(page)) return;
  const open = new Set();
  pending.set(page, open);
  page.on("request", (r) => open.add(r));
  page.on("requestfinished", (r) => open.delete(r));
  page.on("requestfailed", (r) => open.delete(r));
}

async function settle(page, name) {
  track(page);
  try {
    await page.waitForLoadState("networkidle", { timeout: 10000 });
  } catch {
    const urls = [...pending.get(page)].map((r) => r.url().replace(BASE, "")).slice(0, 3);
    notes.push(`${name}: η σελίδα δεν ησύχασε σε 10s (ανοιχτά: ${urls.join(", ") || "κανένα"})`);
    await page.waitForLoadState("load");
  }
}

async function check(page, name, theme, device) {
  await settle(page, name);
  await page.waitForTimeout(150);
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  results.push({ name, theme, device, violations });
  // Tone: students never see a level number, diminutives or school phrasing.
  const text = await page.evaluate(() => document.body.innerText);
  const bad = text.match(/[Εε]πίπεδο\s*\d|χεράκ|Μαθαίνουμε/);
  if (bad) problems.push(`[${device}/${theme}] ${name}: «${bad[0]}» στο κείμενο`);
  // Reflow (WCAG 1.4.10): no sideways scrolling, nothing cut off in the bottom menu.
  const overflow = await page.evaluate(() =>
    document.documentElement.scrollWidth > window.innerWidth + 1 ||
    [...document.querySelectorAll(".bottomnav a")].some((a) => a.scrollWidth > a.clientWidth + 1));
  if (overflow) problems.push(`[${device}/${theme}] ${name}: κείμενο που δεν χωράει (οριζόντιο scroll ή κομμένο μενού)`);
  // Knowledge is shown in words only: no numbers or percentages next to concepts.
  // ("Το έμαθες στην ενότητα 2.2" is a place, not a number about knowledge.)
  const concepts = await page.evaluate(() => [...document.querySelectorAll(".concepts")].map((list) => {
    const copy = list.cloneNode(true);
    copy.querySelectorAll(".concept-where").forEach((el) => el.remove());
    return copy.innerText;
  }));
  if (concepts.some((c) => /\d/.test(c))) problems.push(`[${device}/${theme}] ${name}: αριθμός σε λίστα εννοιών`);
  // Names and language for screen readers (WCAG 3.1.2, 4.1.2, 2.4.6).
  const names = await page.evaluate(() => {
    const name = (el) => (el.getAttribute("aria-label") ?? el.textContent ?? "").replace(/\s+/g, " ").trim();
    const buttons = [...document.querySelectorAll("main button")].filter((b) => b.offsetParent !== null).map(name);
    return {
      foreign: [...document.querySelectorAll("body [lang]")].map((el) => el.getAttribute("lang")).filter((l) => !l.startsWith("el")),
      listenPressed: document.querySelectorAll(".topbar button[aria-pressed]").length,
      duplicates: [...new Set(buttons.filter((b, i) => buttons.indexOf(b) !== i))],
    };
  });
  if (names.foreign.length) problems.push(`[${device}/${theme}] ${name}: κείμενο σημειωμένο σε άλλη γλώσσα (${names.foreign.join(", ")})`);
  if (names.listenPressed) problems.push(`[${device}/${theme}] ${name}: το «Άκου» έχει aria-pressed ενώ αλλάζει και όνομα`);
  if (names.duplicates.length) problems.push(`[${device}/${theme}] ${name}: κουμπιά με το ίδιο όνομα: ${names.duplicates.join(" | ")}`);
  // Paragraphs of the Easy-to-Read text: the gap between them is at least one line (WCAG 1.4.8).
  const tight = await page.evaluate(() => {
    const blocks = [...document.querySelectorAll(".blocks > *")];
    for (let i = 1; i < blocks.length; i++) {
      const gap = blocks[i].getBoundingClientRect().top - blocks[i - 1].getBoundingClientRect().bottom;
      const line = parseFloat(getComputedStyle(blocks[i]).lineHeight);
      if (gap < line - 1) return `${Math.round(gap)}px < ${Math.round(line)}px`;
    }
    return null;
  });
  if (tight) problems.push(`[${device}/${theme}] ${name}: παράγραφοι πολύ κοντά (${tight})`);
  // Plain words (WCAG 3.1.4, 3.1.5) and where am I (2.4.8).
  const words = await page.evaluate(() => {
    const main = document.querySelector("main")?.cloneNode(true);
    // Course material (Easy-to-Read blocks, the original) keeps its own numbers, e.g. z = 1,96.
    main?.querySelectorAll(".table-view, .sr-only, .blocks, .original-paras").forEach((el) => el.remove());
    const text = main?.innerText ?? "";
    const path = location.pathname;
    return {
      shortMonth: text.match(/\d{1,2} (Ιαν|Φεβ|Μαρ|Απρ|Μαΐ|Μαϊ|Ιουν|Ιουλ|Αυγ|Σεπ|Οκτ|Νοε|Δεκ)(?![α-ωά-ώΐΰϊϋ])/)?.[0],
      decimal: text.match(/\d+,\d+/)?.[0],
      percent: text.match(/\d+\s?%/)?.[0],
      studying: /^\/(courses|chapters|sections)(\/|$)/.test(path),
      coursesCurrent: !!document.querySelector('.bottomnav a[href="/courses"][aria-current="page"]'),
      answering: /^\/sections\/\d+\/(questions|exam)$/.test(path),
      titleParts: document.title.split(" · ").length,
    };
  });
  if (words.shortMonth) problems.push(`[${device}/${theme}] ${name}: συντομευμένος μήνας «${words.shortMonth}»`);
  if (words.decimal) problems.push(`[${device}/${theme}] ${name}: δεκαδικός αριθμός «${words.decimal}»`);
  if (words.percent) problems.push(`[${device}/${theme}] ${name}: ποσοστό «${words.percent}» στο κείμενο`);
  if (words.studying && !words.coursesCurrent) problems.push(`[${device}/${theme}] ${name}: το «Μαθήματα» δεν φαίνεται ως τρέχουσα θέση`);
  if (words.answering && words.titleParts < 3) problems.push(`[${device}/${theme}] ${name}: ο τίτλος της σελίδας δεν λέει ποια ενότητα`);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${device}-${theme}-${name}.png`), fullPage: true });
}

// The Greek voices depend on the computer that runs the check. So the check decides: two fake
// Greek voices (that never speak), or none at all; the device's own Greek voices are hidden.
async function voices(context, greek) {
  await context.addInitScript((withGreek) => {
    const fake = withGreek ? [
      { name: "Melina", lang: "el-GR", voiceURI: "test-melina", default: false, localService: true },
      { name: "Microsoft Stefanos - Greek (Greece)", lang: "el-GR", voiceURI: "test-stefanos", default: false, localService: true },
    ] : [];
    const real = speechSynthesis.getVoices.bind(speechSynthesis);
    speechSynthesis.getVoices = () => [...real().filter((v) => !v.lang.toLowerCase().startsWith("el")), ...fake];
    speechSynthesis.speak = () => undefined;
  }, greek);
  return context;
}
const greekVoice = (context) => voices(context, true);

async function api(path, method = "GET", body) {
  const r = await fetch(`${BASE}/api${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  return r.status === 204 ? null : r.json();
}

const setLevel = (sectionId, level) => api(`/sections/${sectionId}/level`, "POST", { level, reason: "manual" });

/** A wrong answer earlier today (in another section), so the next one offers «Πάμε να το δούμε μαζί». */
async function wrongAnswerToday(sectionId) {
  await setLevel(sectionId, 1);
  const q = (await api(`/sections/${sectionId}/questions`)).questions[0];
  const { attempt_id } = await api(`/questions/${q.id}/attempts`, "POST");
  const wrong = q.options.find((o) => o.id !== 0);
  await api(`/attempts/${attempt_id}/answer`, "POST", { option_id: wrong.id });
}

async function run(theme, device) {
  const settings = await api("/settings");
  const colorTheme = theme === "soft" || theme === "dark" ? theme : "light";
  const chosen = { ...settings, fontScale: 1.25, lineSpacing: 2, highContrast: theme === "contrast", colorTheme, autoRead: false, onboarded: true };
  await api("/settings", "PUT", chosen);

  const browser = await chromium.launch();
  const viewport = device === "phone" ? { width: 390, height: 844 } : { width: 1280, height: 900 };
  const context = await greekVoice(await browser.newContext({ viewport, locale: "el-GR" }));
  const page = await context.newPage();
  // Every settings save from the page, to explain a "settings changed" problem if one appears.
  const saves = [];
  page.on("request", (r) => {
    if (r.method() === "PUT" && r.url().endsWith("/api/settings")) saves.push(`${new URL(page.url()).pathname}: ${r.postData()}`);
  });
  const go = async (path, name) => {
    await page.goto(`${BASE}${path}`);
    await check(page, name, theme, device);
  };

  // The colour theme the student chose is the one on the page (WCAG 1.4.8).
  await page.goto(`${BASE}/settings/colors`);
  await page.getByRole("heading", { level: 1 }).waitFor();
  const applied = await page.evaluate(() => document.documentElement.dataset.theme ?? "light");
  if (applied !== colorTheme) problems.push(`[${device}/${theme}] το θέμα χρωμάτων «${colorTheme}» δεν εφαρμόστηκε (${applied})`);
  await check(page, "settings-colors", theme, device);

  // First use: the questions about reading and listening come before anything else (Welcome).
  await api("/settings", "PUT", { ...chosen, onboarded: false });
  await page.goto(`${BASE}/courses`);
  await page.getByRole("heading", { level: 1, name: "Καλώς ήρθες" }).waitFor();
  await check(page, "welcome-intro", theme, device);
  await page.getByRole("button", { name: "Ξεκίνα" }).click();
  for (let i = 1; i <= 10; i++) {
    await page.getByText(/^Ερώτηση \d+ από \d+$/).or(page.getByRole("heading", { level: 1, name: "Έτοιμο" })).first().waitFor();
    if (await page.getByRole("heading", { level: 1, name: "Έτοιμο" }).count()) break;
    await check(page, `welcome-question-${i}`, theme, device);
    await page.getByRole("button", { name: "Συνέχεια", exact: true }).click();
  }
  await check(page, "welcome-done", theme, device);
  await page.getByRole("button", { name: "Συνέχεια", exact: true }).click();
  await page.waitForURL(`${BASE}/`);
  await api("/settings", "PUT", chosen);

  // Step 7: set-up together with a trusted person (optional, from the first-use tip).
  const focusLost = async (what) => {
    if (await page.evaluate(() => document.activeElement === document.body)) problems.push(`[${device}/${theme}] ${what}: το focus έπεσε στην αρχή της σελίδας`);
  };
  await go("/setup-together", "setup-intro");
  await page.getByRole("button", { name: "Ξεκίνα" }).click();
  // Wait for each step's own title: the previous step's h1 is still there for a moment.
  for (const [name, title] of [["setup-font", "Ποιο μέγεθος γραμμάτων"], ["setup-colours", "Ποια χρώματα"], ["setup-read", "Σε βοηθά να ακούς"],
    ["setup-practice-text", "Ένα δοκιμαστικό κείμενο"], ["setup-practice-question", "Μια δοκιμαστική ερώτηση"]]) {
    await page.getByRole("heading", { level: 1, name: new RegExp(title) }).waitFor();
    await check(page, name, theme, device);
    if (name === "setup-read" && !(await page.getByRole("group", { name: "Πόσο γρήγορα να μιλά;" }).count())) {
      problems.push(`[${device}/${theme}] setup-read: λείπει η επιλογή ταχύτητας`);
    }
    await page.getByRole("button", { name: "Συνέχεια" }).click();
  }
  await page.getByRole("heading", { level: 1, name: /να βλέπει την πρόοδό σου/ }).waitFor();
  await page.getByLabel("Ναι", { exact: true }).check();
  await page.getByLabel("Πώς τον λένε ή πώς τη λένε;").fill("Ελένη");
  await page.getByRole("button", { name: "Δώσε πρόσβαση" }).click();
  await page.getByRole("button", { name: "Αντίγραψε τον σύνδεσμο" }).waitFor();
  await focusLost("setup «Δώσε πρόσβαση»");
  await check(page, "setup-supporter", theme, device);
  await page.getByRole("button", { name: "Συνέχεια" }).click();
  await page.getByRole("heading", { level: 1, name: "Έτοιμο" }).waitFor();
  await check(page, "setup-done", theme, device);
  for (const s of await api("/supporters")) if (s.name === "Ελένη") await api(`/supporters/${s.id}`, "DELETE");
  await api("/settings", "PUT", chosen);

  // "Σήμερα" with the demo clock: before the 11:00 class, then after it.
  await go("/?demo=1&moment=before", "today-before");
  await page.goto(`${BASE}/?demo=1&moment=after`);
  await settle(page, "after-click");
  await check(page, "today-after", theme, device);
  const confirmYes = page.getByRole("button", { name: "Ναι", exact: true });
  if (await confirmYes.isVisible().catch(() => false)) {
    await confirmYes.click();
    await page.getByText("Αποθηκεύτηκε").waitFor();
    await check(page, "today-confirmed", theme, device);
  }
  await page.goto(`${BASE}/?demo=0`);
  await page.waitForFunction(() => sessionStorage.getItem("studybuddy-demo") === null);
  await go("/courses", "courses");
  await go("/courses/new", "new-course");
  const firstFree = page.getByRole("checkbox").first();
  if (await firstFree.count()) {
    await firstFree.check();
    await check(page, "new-course-picked", theme, device);
  }
  await go("/courses/remove", "remove-course");
  await go("/courses/1/delete", "remove-course-confirm");
  await go("/courses/1", "course");

  // Upload: straight to the sections, no placement question.
  await page.goto(`${BASE}/courses/1/upload`);
  await page.setInputFiles("#pdf", PDF);
  await check(page, "upload", theme, device);
  await page.getByRole("button", { name: "Ανέβασε", exact: true }).click();
  await page.getByRole("button", { name: "Ξεκίνα από την αρχή" }).waitFor();
  await check(page, "chapter", theme, device);
  const chapterId = page.url().split("/").pop();
  const chapter = await api(`/documents/${chapterId}`);
  const sec = Object.fromEntries(chapter.sections.map((s) => [s.number, s.id]));
  // A new chapter whose concepts are known: an offer that names them, the student decides.
  if (chapter.known_start) {
    const offer = page.getByText(chapter.known_start.message);
    if (!(await offer.isVisible().catch(() => false))) problems.push(`[${device}/${theme}] chapter: η πρόταση «Ξέρεις ήδη…» δεν φαίνεται`);
    for (const label of ["Ναι, με μειωμένη εξωτερική καθοδήγηση", "Όχι, κράτα το όπως είναι"]) {
      if (!(await page.getByRole("button", { name: label }).count())) problems.push(`[${device}/${theme}] chapter: λείπει το κουμπί «${label}»`);
    }
  }

  // --- Level 1 (3.4): Easy-to-Read, explaining hints -------------------------------------------
  await setLevel(sec["3.4"], 1);
  await go(`/sections/${sec["3.4"]}`, "study-level1");
  if (await page.getByText("Προεπισκόπηση για την παρουσίαση").count()) {
    problems.push(`[${device}/${theme}] the level preview is on the page outside demo mode`);
  }
  await page.goto(`${BASE}/sections/${sec["3.4"]}?demo=1`);
  const preview = page.getByRole("group", { name: "Δες την ενότητα με άλλο τρόπο μελέτης" });
  await preview.getByRole("button", { name: "Αυτοκατευθυνόμενη μάθηση" }).click();
  await check(page, "study-preview-autonomous", theme, device);
  await page.goto(`${BASE}/?demo=0`);
  await page.waitForFunction(() => sessionStorage.getItem("studybuddy-demo") === null);
  // No «Βοήθεια» up front. A wrong answer earlier today makes the next one «Δεν πειράζει!» with help.
  await wrongAnswerToday(sec["3.1"]);
  await page.goto(`${BASE}/sections/${sec["3.4"]}/questions`);
  await page.getByRole("heading", { level: 1, name: /Ερώτηση 1/ }).waitFor();
  if (await page.getByRole("button", { name: /Βοήθεια|Πάμε να το δούμε μαζί/ }).count()) {
    problems.push(`[${device}/${theme}] question: υπάρχει βοήθεια πριν από λάθος απάντηση`);
  }
  await page.locator(".btn-option", { hasNotText: "Το διάστημα μικραίνει" }).first().click();
  await page.getByText("Δεν πειράζει! Κάθε προσπάθεια σε βοηθάει να το καταλάβεις καλύτερα.").waitFor();
  await focusLost("question λάθος απάντηση");
  await check(page, "question-level1-never-mind", theme, device);
  await page.getByRole("button", { name: "Πάμε να το δούμε μαζί" }).click();
  await page.getByText("Υπόδειξη 1 από 4").waitFor();
  await page.getByRole("button", { name: "Πάμε να το δούμε μαζί" }).click();
  await page.getByText("Υπόδειξη 2 από 4").waitFor();
  await check(page, "question-level1-hints", theme, device);
  await page.getByRole("button", { name: "Το διάστημα μικραίνει" }).click();
  await page.getByText("Σωστά. Το βρήκες.").waitFor();
  await check(page, "question-level1-answered", theme, device);

  // --- Same topic (3.2): a proposal; the student says yes -------------------------------------
  await page.goto(`${BASE}/sections/${sec["3.2"]}`);
  const yes = page.getByRole("button", { name: "Ναι, ας δοκιμάσω" });
  await page.getByRole("link", { name: "Άλλαξε τρόπο μελέτης" }).waitFor();
  if (await yes.isVisible().catch(() => false)) {
    await check(page, "study-same-topic-proposal", theme, device);
    await yes.click();
    await page.locator(".level", { hasText: "Με μειωμένη εξωτερική καθοδήγηση" }).first().waitFor();
  }
  await setLevel(sec["3.2"], 4);
  await page.reload();
  await check(page, "study-level4-original-first", theme, device);

  // --- Level 4 (3.2): after a wrong written answer, help points into the original -------------
  await page.goto(`${BASE}/sections/${sec["3.2"]}/questions`);
  await page.getByRole("button", { name: "Απάντησε σε ερωτήσεις" }).click();
  await page.getByLabel("Γράψε την απάντησή σου με δικά σου λόγια").fill("δεν ξέρω");
  await page.getByRole("button", { name: "Στείλε την απάντηση" }).click();
  await page.getByRole("button", { name: "Πάμε να το δούμε μαζί" }).waitFor();
  for (const step of [1, 2, 3]) {
    await page.getByRole("button", { name: "Πάμε να το δούμε μαζί" }).click();
    await page.getByText(`Ψάξε στο κείμενο: βήμα ${step} από 3`).waitFor();
  }
  await check(page, "question-level4-pick", theme, device);
  await page.locator(".sentence-btn").nth(1).click();
  await page.getByText("Δεν είναι αυτή.", { exact: false }).waitFor();
  await page.locator(".sentence-btn").nth(0).click();
  await page.getByText("Τη βρήκες. Τώρα απάντησε").waitFor();
  await check(page, "question-level4-found", theme, device);
  await page.getByLabel("Γράψε την απάντησή σου με δικά σου λόγια").fill("ένα εύρος τιμών");
  await page.getByRole("button", { name: "Στείλε την απάντηση" }).click();
  await page.getByText("Σωστά. Το βρήκες.").waitFor();
  await check(page, "question-level4-answered", theme, device);

  // --- A break, and stopping for the day: real dialogs, focus comes back ----------------------
  await page.goto(`${BASE}/sections/${sec["3.4"]}`);
  await page.getByRole("button", { name: "Χρειάζομαι διάλειμμα!" }).click();
  const pause = page.getByRole("dialog", { name: "Χρειάζομαι διάλειμμα!" });
  await pause.waitFor();
  await page.getByRole("button", { name: "5 λεπτά", exact: true }).click();
  await page.getByText("Το διάλειμμα τελειώνει στις", { exact: false }).waitFor();
  await check(page, "break-dialog", theme, device);
  await page.keyboard.press("Escape");
  await pause.waitFor({ state: "detached" });
  if (!(await page.evaluate(() => document.activeElement?.textContent?.includes("Χρειάζομαι διάλειμμα!")))) {
    problems.push(`[${device}/${theme}] break: το focus δεν γύρισε στο κουμπί`);
  }
  await page.getByRole("button", { name: "Σταματάω για σήμερα" }).click();
  await page.getByRole("dialog", { name: "Φοβερή δουλειά για σήμερα!" }).getByText("Χρόνος μελέτης", { exact: false }).waitFor();
  await check(page, "stop-for-today", theme, device);
  await page.getByRole("button", { name: "Θέλω να συνεχίσω" }).click();

  await go("/help", "help");
  if ((await page.getByRole("link", { name: "κάλεσε το 112" }).getAttribute("href").catch(() => null)) !== "tel:112") problems.push(`[${device}/${theme}] help: λείπει το 112`);
  if (!(await page.getByText("Υπηρεσία Ψυχολογικής Συμβουλευτικής ΕΚΠΑ").count())) problems.push(`[${device}/${theme}] help: λείπει η Ψυχολογική Συμβουλευτική`);

  // --- Step 7: the review queue (a supporter) and «Απαντήσεις από ανθρώπους» on «Σήμερα» --------
  const reviewer = await api("/supporters", "POST", { name: "Ελεγκτής" });
  const word = `ομοσκεδαστικότητα${theme}${device}`; // one word per run: explained words stay explained
  await api(`/sections/${sec["3.4"]}/unknown-words`, "POST", { word });
  await go(`/shared/${reviewer.token}`, "shared-with-review-link");
  await go(`/shared/${reviewer.token}/review`, "review-queue");
  const checked = page.getByRole("button", { name: /^Το έλεγξα/ }).first();
  if (await checked.count()) {
    await checked.click();
    await page.getByText("σημειώθηκε ως ελεγμένη").waitFor();
    await focusLost("ουρά «Το έλεγξα»");
  }
  await page.getByLabel(`Απλή εξήγηση για τη λέξη «${word}»`).fill("όταν η διασπορά είναι ίδια παντού");
  await page.getByRole("button", { name: `Αποθήκευση εξήγησης για «${word}»` }).click();
  await page.getByText(`Η εξήγηση για «${word}» αποθηκεύτηκε`).waitFor();
  await focusLost("ουρά «Αποθήκευση εξήγησης»");
  await check(page, "review-queue-after", theme, device);
  await go("/", "today-notifications");
  if (!(await page.locator("#card-notifications").count())) problems.push(`[${device}/${theme}] «Σήμερα»: δεν φάνηκε η κάρτα «Ειδοποιήσεις»`);
  await go("/notifications", "notifications");
  // Forum: the student asks about this section, the supporter answers from their link.
  await go(`/forum/new?section=${sec["3.4"]}`, "forum-new");
  await page.getByLabel("Τι θέλεις να ρωτήσεις; (σύντομα)").fill(`Τι είναι το δείγμα; (${theme}/${device})`);
  await page.getByLabel("Γράψε περισσότερα").fill("Δεν κατάλαβα την πρώτη παράγραφο.");
  await page.getByRole("button", { name: "Στείλε την ερώτηση" }).click();
  await page.getByRole("heading", { level: 1, name: "Η ερώτησή σου στάλθηκε" }).waitFor();
  await check(page, "forum-sent", theme, device);
  await page.getByRole("link", { name: "Δες την ερώτηση" }).click();
  await page.getByLabel("Γράψε κάτι ακόμα").waitFor();
  const threadId = page.url().split("/").pop();
  await check(page, "forum-thread", theme, device);
  await go(`/shared/${reviewer.token}/forum`, "supporter-forum");
  await go(`/shared/${reviewer.token}/forum/${threadId}`, "supporter-thread");
  await page.getByLabel(/Η απάντησή σας/).fill("Δείγμα είναι οι λίγοι που ρωτάμε.");
  await page.getByRole("button", { name: "Στείλε" }).click();
  await page.getByText("Το μήνυμα στάλθηκε.").first().waitFor();
  await focusLost("forum «Στείλε»");
  await check(page, "supporter-thread-replied", theme, device);
  await go("/forum", "forum-list");
  await api(`/supporters/${reviewer.id}`, "DELETE");

  // --- A formula (3.3, Easy-to-Read): its symbols are read in Greek ----------------------------
  await setLevel(sec["3.3"], 1);
  await page.goto(`${BASE}/sections/${sec["3.3"]}`);
  await page.getByRole("heading", { level: 1 }).waitFor();
  let formula = false;
  for (let i = 0; i < 10 && !formula; i++) {
    await settle(page, "after-click");
    formula = (await page.locator(".formula").count()) > 0;
    const more = page.getByRole("button", { name: "Συνέχεια", exact: true });
    if (!formula && (await more.isVisible().catch(() => false))) await more.click();
    else break;
  }
  if (formula) await check(page, "study-formula", theme, device);
  else problems.push(`[${device}/${theme}] δεν βρέθηκε ο τύπος της ενότητας 3.3`);

  // --- Level 4 (3.3): key points, own question, exam practice ---------------------------------
  await setLevel(sec["3.3"], 4);
  await go(`/sections/${sec["3.3"]}`, "study-level4");
  await go(`/sections/${sec["3.3"]}/questions`, "level4-menu");
  await page.getByRole("button", { name: "Γράψε τα βασικά σημεία" }).click();
  await page.getByLabel("Γράψε με δικά σου λόγια τα βασικά σημεία της ενότητας").fill("Μέση τιμή μείον και συν το περιθώριο.");
  await page.getByRole("button", { name: "Δες τα βασικά σημεία" }).click();
  await page.getByText("Τα είχες;").waitFor();
  await check(page, "level4-keypoints", theme, device);
  await page.goto(`${BASE}/sections/${sec["3.3"]}/questions`);
  await page.getByRole("button", { name: "Γράψε μια δική σου ερώτηση" }).click();
  await check(page, "level4-own-question", theme, device);
  await page.goto(`${BASE}/sections/${sec["3.3"]}/exam`);
  await page.getByText("Ναι, θέλω χρονόμετρο").click();
  await check(page, "exam-setup", theme, device);
  await page.getByRole("button", { name: "Ξεκίνα" }).click();
  await page.getByLabel("Η απάντησή σου").waitFor();
  await check(page, "exam-question", theme, device);
  await go(`/sections/${sec["3.3"]}/level`, "change-level");

  // --- Accessibility settings are the same at every support level ------------------------------
  const looks = [];
  for (const level of [1, 2, 4]) {
    await setLevel(sec["3.4"], level);
    await page.goto(`${BASE}/sections/${sec["3.4"]}`);
    await page.getByRole("heading", { level: 1 }).waitFor();
    looks.push(await page.evaluate(() => ({
      font: getComputedStyle(document.documentElement).fontSize,
      line: getComputedStyle(document.body).lineHeight,
      contrast: document.documentElement.classList.contains("high-contrast"),
      motion: document.documentElement.classList.contains("reduce-motion"),
    })));
  }
  if (new Set(looks.map((l) => JSON.stringify(l))).size !== 1) {
    problems.push(`[${device}/${theme}] settings differ between levels: ${JSON.stringify(looks)}`);
  }
  const saved = await api("/settings");
  if (JSON.stringify(saved) !== JSON.stringify(chosen)) {
    problems.push(`[${device}/${theme}] settings changed: ${JSON.stringify(saved)} (saves from the page: ${saves.join(" | ") || "none"})`);
  }
  await setLevel(sec["3.4"], 1);

  // Πρόοδος: a short overview (at most 2 phone screens) and the details per course.
  await go("/progress", "progress");
  if (device === "phone") {
    // Measured with the default letter size and spacing; larger letters make every page longer.
    await api("/settings", "PUT", { ...chosen, fontScale: 1, lineSpacing: 1.6 });
    await page.reload();
    await page.locator(".lead").waitFor();
    const screens = await page.evaluate(() => document.documentElement.scrollHeight / window.innerHeight);
    if (screens > 2) problems.push(`[${device}/${theme}] progress: ${screens.toFixed(1)} οθόνες στο κινητό (στόχος: έως 2)`);
    await api("/settings", "PUT", chosen);
    await page.reload();
    await page.locator(".lead").waitFor();
  }
  if (!(await page.getByText(/^Σε όλα τα μαθήματα/).count())) problems.push(`[${device}/${theme}] progress: η πρόταση δεν λέει «Σε όλα τα μαθήματα»`);
  const allMilestones = page.locator("details.all-milestones > summary");
  if (await allMilestones.count()) {
    await allMilestones.click();
    await check(page, "progress-all-milestones", theme, device);
  }
  for (const c of await api("/courses")) {
    const details = await api(`/progress/${c.id}`);
    await page.goto(`${BASE}/progress`);
    await page.getByRole("link", { name: `Δες λεπτομέρειες για το μάθημα ${c.name}` }).click();
    await page.getByRole("heading", { level: 1, name: c.name }).waitFor();
    await focusLost(`progress → ${c.name}`);
    await check(page, `progress-course-${c.id}`, theme, device);
    const charted = await page.locator(".chart").count();
    if (details.enough_days && !charted) problems.push(`[${device}/${theme}] progress ${c.name}: λείπει το γράφημα`);
    if (!details.enough_days && (charted || !(await page.getByText("Μάζεψε λίγες ακόμα μέρες για να δεις γράφημα").count()))) {
      problems.push(`[${device}/${theme}] progress ${c.name}: με λιγότερες από 4 μέρες πρέπει να έχει μόνο την πρόταση, όχι γράφημα`);
    }
    if (await page.getByText("Τρόπος μελέτης σε κάθε ενότητα").count()) problems.push(`[${device}/${theme}] progress ${c.name}: έμεινε ο «Τρόπος μελέτης σε κάθε ενότητα»`);
    const changes = page.locator("details.level-changes > summary", { hasText: "Πορεία μελέτης" });
    if (details.level_history.length) {
      if (!(await changes.count())) problems.push(`[${device}/${theme}] progress ${c.name}: το ιστορικό δεν είναι κλειστό πίσω από «Πορεία μελέτης»`);
      else {
        await changes.click();
        await check(page, `progress-course-${c.id}-changes`, theme, device);
      }
    }
  }
  await go("/settings", "settings");
  await go("/settings/text", "settings-text");
  await go("/settings/sound", "settings-sound");
  // Φωνή: only Greek voices, names without «- Greek (Greece)», a «Δοκίμασε» per voice; saved on the device.
  await go("/settings/voice", "settings-voice");
  const voiceNames = await page.getByRole("group", { name: "Φωνή" }).locator("label").allInnerTexts();
  if (JSON.stringify(voiceNames.map((n) => n.trim())) !== JSON.stringify(["Melina", "Microsoft Stefanos"])) {
    problems.push(`[${device}/${theme}] settings-voice: φωνές ${JSON.stringify(voiceNames)}`);
  }
  await page.getByRole("radio", { name: "Microsoft Stefanos" }).check();
  await page.getByText("Αποθηκεύτηκε.").waitFor();
  await focusLost("settings-voice «Microsoft Stefanos»");
  await page.getByRole("radio", { name: "Πιο αργά" }).check();
  await check(page, "settings-voice-chosen", theme, device);
  const kept = await page.evaluate(() => localStorage.getItem("studybuddy-voice"));
  if (!kept?.includes("test-stefanos") || !kept.includes("0.7")) problems.push(`[${device}/${theme}] settings-voice: η επιλογή δεν κρατήθηκε (${kept})`);
  await page.evaluate(() => localStorage.removeItem("studybuddy-voice"));
  // Without a Greek voice: the message, and no «Άκου» that would read with the wrong pronunciation.
  const silent = await (await voices(await browser.newContext({ viewport, locale: "el-GR" }), false)).newPage();
  await silent.goto(`${BASE}/settings/voice`);
  await silent.getByText("Η συσκευή σου δεν έχει ελληνική φωνή.", { exact: false }).waitFor();
  if (await silent.getByRole("button", { name: "Άκου" }).count()) problems.push(`[${device}/${theme}] χωρίς ελληνική φωνή φαίνεται το «Άκου»`);
  await check(silent, "settings-voice-none", theme, device);
  await silent.close();
  // Two supporters: each row's buttons must say whose access they change.
  const helpers = [await api("/supporters", "POST", { name: "Μαρία" }), await api("/supporters", "POST", { name: "Νίκος" })];
  await go("/settings/supporter", "supporter");
  for (const h of helpers) await api(`/supporters/${h.id}`, "DELETE");
  await go("/accessibility", "statement");
  const supporter = await api("/supporters", "POST", { name: "Έλεγχος" });
  await go(`/shared/${supporter.token}`, "shared");
  const stats = (await api("/courses"))[0];
  await page.getByRole("link", { name: `Δες λεπτομέρειες για το μάθημα ${stats.name}` }).click();
  await page.getByRole("heading", { level: 1, name: stats.name }).waitFor();
  await check(page, "shared-course", theme, device);
  await api(`/supporters/${supporter.id}`, "DELETE");

  // «Ρώτα κάποιον» and the student community (demo only): pseudonym, moderation before anyone sees a post.
  await go("/forum?demo=1", "ask-someone-demo");
  await page.getByRole("link", { name: "Πήγαινε στην Κοινότητα" }).click();
  await page.getByRole("heading", { level: 1, name: "Κοινότητα φοιτητών" }).waitFor();
  await check(page, "community-welcome", theme, device);
  await page.getByRole("button", { name: "Συμφωνώ με τους κανόνες και μπαίνω" }).click();
  await page.getByText("Το ψευδώνυμο θέλει").waitFor();
  await check(page, "community-pseudonym-error", theme, device);
  await page.getByRole("button", { name: "Πεύκο", exact: true }).click();
  await page.getByRole("button", { name: "Συμφωνώ με τους κανόνες και μπαίνω" }).click();
  await page.getByRole("heading", { name: "Αναρτήσεις" }).waitFor();
  await check(page, "community-list", theme, device);
  await page.getByRole("button", { name: "Νέα ανάρτηση" }).click();
  await page.getByLabel("Τι θέλεις να γράψεις στην κοινότητα;").fill("Ψάχνω συμφοιτητές για διάβασμα. Αν θες, πάρε με στο 6912345678.");
  await page.getByRole("button", { name: "Στείλε για έγκριση" }).click();
  await page.getByText("Σίγουρα θες να το μοιραστείς;").waitFor();
  await check(page, "community-contact-warning", theme, device);
  await page.getByRole("button", { name: "Ναι, μοιράσου το" }).click();
  await page.getByRole("status").getByText("Στάλθηκε για έγκριση").waitFor();
  await check(page, "community-sent", theme, device);
  await go("/community/milestone", "milestone-choose");
  await go("/community/moderate", "community-moderation");
  const approve = page.getByRole("button", { name: /^Εγκρίνω/ }).first();
  if (await approve.isVisible().catch(() => false)) {
    await approve.click();
    await page.getByText("Εγκρίθηκε.").waitFor();
    await check(page, "community-moderation-approved", theme, device);
  }
  await page.goto(`${BASE}/?demo=0`);
  await page.waitForFunction(() => sessionStorage.getItem("studybuddy-demo") === null);
  await go("/forum", "ask-someone");
  if (await page.getByRole("link", { name: "Πήγαινε στην Κοινότητα" }).count()) problems.push(`[${device}/${theme}] «Κοινότητα» outside demo`);
  const off = await fetch(`${BASE}/api/community/posts`);
  if (off.status !== 403) problems.push(`[${device}/${theme}] /api/community/posts answered ${off.status} outside demo`);

  // The chapter offer, answered: the choice is said and focus stays on the page.
  const fresh = await fetch(`${BASE}/api/courses/${stats.id}/documents`, {
    method: "POST", body: (() => { const f = new FormData(); f.append("file", new Blob([readFileSync(PDF)], { type: "application/pdf" }), "k3.pdf"); return f; })(),
  }).then((r) => r.json());
  if (fresh.known_start) {
    await page.goto(`${BASE}/chapters/${fresh.id}`);
    await page.getByRole("button", { name: "Όχι, κράτα το όπως είναι" }).click();
    await page.getByText("Εντάξει. Ο τρόπος μελέτης μένει όπως είναι.").waitFor();
    await focusLost("chapter «Όχι, κράτα το όπως είναι»");
    await check(page, "chapter-known-start-no", theme, device);
  }
  await go("/nothing-here", "not-found");

  await browser.close();
  await api("/settings", "PUT", { ...settings, onboarded: true });
}

// --- Layout: zoom, text spacing, forced colors, the chart ----------------------------------------

// 400% zoom on a 1280x1024 screen = a 320x256 window. Phones held sideways are about as short.
const ZOOM_400 = { width: 320, height: 256 };
// WCAG 1.4.12: the student's own styles may set these; nothing may be cut off.
const TEXT_SPACING = `* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }
  p { margin-bottom: 2em !important; }`;

async function chartedCourse() {
  for (const c of await api("/courses")) if ((await api(`/progress/${c.id}`)).enough_days) return c.id;
  problems.push("[chart] κανένα μάθημα δεν έχει αρκετές μέρες για γράφημα (seed_demo --reset;)");
  return (await api("/courses"))[0].id;
}

async function layoutPaths() {
  const course = (await api("/courses"))[0];
  const chapter = (await api(`/courses/${course.id}/documents`))[0];
  const section = chapter.sections.find((s) => s.number === "3.4") ?? chapter.sections[0];
  return [
    ["/", "today"], ["/courses", "courses"], [`/sections/${section.id}`, "study"],
    [`/sections/${section.id}/questions`, "questions"], ["/progress", "progress"], [`/progress/${course.id}`, "progress-course"],
    ["/settings", "settings"], ["/help", "help"],
  ];
}

async function layout() {
  const settings = await api("/settings");
  await api("/settings", "PUT", { ...settings, autoRead: false, onboarded: true });
  const paths = await layoutPaths();
  const browser = await chromium.launch();

  // Reflow at 400% (1.4.10) and focus never hidden under the bars (2.4.11).
  const zoom = await (await greekVoice(await browser.newContext({ viewport: ZOOM_400, locale: "el-GR" }))).newPage();
  for (const [path, name] of paths) {
    await zoom.goto(`${BASE}${path}`);
    await settle(zoom, `zoom ${name}`);
    const room = await zoom.evaluate(() => {
      const fixed = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return 0;
        const pos = getComputedStyle(el).position;
        return pos === "fixed" || pos === "sticky" ? el.getBoundingClientRect().height : 0;
      };
      return {
        bars: (fixed(".topbar") + fixed(".bottomnav")) / window.innerHeight,
        sideways: document.documentElement.scrollWidth > window.innerWidth + 1,
      };
    });
    if (room.sideways) problems.push(`[zoom 400%] ${name}: οριζόντιο scroll`);
    if (room.bars > 0.4) problems.push(`[zoom 400%] ${name}: η πάνω μπάρα και το κάτω μενού πιάνουν ${Math.round(room.bars * 100)}% του ύψους`);
    for (let i = 0; i < 25; i++) {
      await zoom.keyboard.press("Tab");
      const hidden = await zoom.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        const r = el.getBoundingClientRect();
        const covered = document.elementFromPoint(r.left + r.width / 2, Math.min(r.top + r.height / 2, innerHeight - 1));
        return covered && !el.contains(covered) && !covered.contains(el) ? (el.textContent || el.tagName).trim().slice(0, 40) : null;
      });
      if (hidden) {
        problems.push(`[zoom 400%] ${name}: το focus κρύβεται κάτω από μπάρα («${hidden}»)`);
        break;
      }
    }
  }

  // Text spacing (1.4.12).
  const spaced = await (await greekVoice(await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "el-GR" }))).newPage();
  for (const [path, name] of paths) {
    await spaced.goto(`${BASE}${path}`);
    await settle(spaced, `spacing ${name}`);
    await spaced.addStyleTag({ content: TEXT_SPACING });
    const cut = await spaced.evaluate(() => [...document.querySelectorAll("body *")]
      .filter((el) => !el.closest(".sr-only") && el.textContent.trim() && el.children.length === 0)
      .filter((el) => {
        const st = getComputedStyle(el);
        const clips = ["hidden", "clip"].includes(st.overflowX) || ["hidden", "clip"].includes(st.overflowY);
        return clips && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1);
      })
      .map((el) => el.textContent.trim().slice(0, 30)));
    const sideways = await spaced.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    if (cut.length) problems.push(`[text spacing] ${name}: κομμένο κείμενο: ${cut.join(" | ")}`);
    if (sideways) problems.push(`[text spacing] ${name}: οριζόντιο scroll`);
  }

  // Forced colors (Windows High Contrast): states must not depend on colour (1.4.1, 1.4.11).
  const forced = await (await greekVoice(await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "el-GR", forcedColors: "active" }))).newPage();
  const study = paths.find(([, n]) => n === "study")[0];
  await forced.goto(`${BASE}${study}`);
  await forced.getByRole("button", { name: "Έξυπνο κείμενο" }).waitFor();
  await check(forced, "study-forced-colors", "forced", "phone");
  const toggles = await forced.evaluate(() => {
    const look = (el) => {
      const st = getComputedStyle(el);
      const tick = [...el.querySelectorAll("svg")].some((s) => s.classList.contains("tick") && getComputedStyle(s).display !== "none");
      return { border: `${st.borderStyle} ${st.borderWidth}`, outline: `${st.outlineStyle} ${st.outlineWidth}`, tick };
    };
    const on = document.querySelector('.btn-toggle[aria-pressed="true"]');
    const off = document.querySelector('.btn-toggle[aria-pressed="false"]');
    return on && off ? { on: look(on), off: look(off) } : null;
  });
  if (!toggles || (!toggles.on.tick && JSON.stringify(toggles.on) === JSON.stringify(toggles.off))) {
    problems.push(`[forced colors] study: το επιλεγμένο «Έξυπνο κείμενο/Αρχική μορφή» μοιάζει με το άλλο`);
  }
  const steps = await forced.evaluate(() => {
    const on = document.querySelector(".step-on"), off = document.querySelector(".step-off");
    return on && off ? [getComputedStyle(on).fill, getComputedStyle(off).fill] : null;
  });
  if (steps && steps[0] === steps[1]) problems.push(`[forced colors] study: τα σκαλοπάτια του επιπέδου φαίνονται όλα ίδια`);
  const charted = await chartedCourse();
  await forced.goto(`${BASE}/progress/${charted}`);
  await forced.locator(".chart").first().waitFor();
  const bars = await forced.evaluate(() => {
    const bar = document.querySelector(".chart .bar");
    return bar ? getComputedStyle(bar).fill : null;
  });
  if (!bars || bars === "none" || bars === "rgba(0, 0, 0, 0)") problems.push(`[forced colors] progress: οι μπάρες του γραφήματος δεν φαίνονται`);
  await check(forced, "progress-forced-colors", "forced", "phone");

  // The chart on a narrow screen: text that grows with the settings (1.4.4),
  // a pop-up that stays inside and closes with Escape (1.4.13, 1.4.10).
  const narrow = await (await greekVoice(await browser.newContext({ viewport: { width: 320, height: 640 }, locale: "el-GR" }))).newPage();
  await narrow.goto(`${BASE}/progress/${charted}`);
  const chart = narrow.locator(".chart").first();
  await chart.waitFor();
  if (await chart.locator("svg text").count()) problems.push(`[chart] progress: κείμενο μέσα στο SVG (δεν μεγαλώνει με τις ρυθμίσεις)`);
  const lastBar = chart.locator(".chart-box svg g.day").last();
  if (await lastBar.count()) {
    await lastBar.hover();
    const tip = chart.locator(".tooltip");
    await tip.waitFor();
    const inside = await narrow.evaluate(() => {
      const t = document.querySelector(".tooltip").getBoundingClientRect();
      const box = document.querySelector(".chart-box").getBoundingClientRect();
      return t.left >= box.left - 1 && t.right <= box.right + 1;
    });
    if (!inside) problems.push(`[chart] progress: το αναδυόμενο βγαίνει έξω από το γράφημα`);
    await narrow.keyboard.press("Escape");
    if (await tip.count()) problems.push(`[chart] progress: το αναδυόμενο δεν κλείνει με Escape`);
  } else {
    problems.push(`[chart] progress: δεν βρέθηκαν μπάρες (g.day) για τον έλεγχο`);
  }

  await browser.close();
  await api("/settings", "PUT", settings);
}

// --- The new UI (docs/ui-redesign.md): every route, 320/390/1280px, letters 1× and 2× ------------
// No sideways scroll, at most one main button, no motion after 5 seconds, the mascot whole in its circle.

async function everyRoute() {
  const courses = await api("/courses");
  const course = courses[0];
  const chapter = (await api(`/courses/${course.id}/documents`))[0];
  const sections = chapter.sections;
  const study = sections.find((s) => s.number) ?? sections[0];
  const autonomous = sections[sections.length - 1];
  await setLevel(study.id, 1);
  await setLevel(autonomous.id, 4);
  const helper = await api("/supporters", "POST", { name: "Έλεγχος σχεδίου" });
  const threads = await api("/forum/threads");
  const paths = [
    "/", "/?demo=1", "/courses", "/courses/new", "/courses/remove", `/courses/${course.id}`, `/courses/${course.id}/upload`,
    `/courses/${course.id}/delete`, `/chapters/${chapter.id}`, `/sections/${study.id}`, `/sections/${study.id}/level`,
    `/sections/${study.id}/questions`, `/sections/${autonomous.id}/questions`, `/sections/${autonomous.id}/exam`,
    "/help", "/setup-together", "/notifications", "/forum", `/forum/new?section=${study.id}`,
    ...(threads.length ? [`/forum/${threads[0].id}`] : []),
    "/progress", `/progress/${course.id}`, "/settings", "/settings/text", "/settings/colors", "/settings/sound",
    "/settings/voice", "/settings/motion", "/settings/supporter", "/accessibility", `/shared/${helper.token}`,
    `/shared/${helper.token}/progress/${course.id}`, `/shared/${helper.token}/review`, `/shared/${helper.token}/forum`, "/nothing-here",
  ];
  return { paths, helper, study };
}

async function redesign() {
  const settings = await api("/settings");
  const { paths, helper, study } = await everyRoute();
  const browser = await chromium.launch();
  for (const [width, scale] of [[320, 1], [390, 1], [1280, 1], [320, 2], [390, 2], [1280, 2]]) {
    await api("/settings", "PUT", { ...settings, fontScale: scale, lineSpacing: scale > 1 ? 2.4 : 1.6, autoRead: false, onboarded: true, reducedMotion: false });
    const page = await (await greekVoice(await browser.newContext({ viewport: { width, height: 800 }, locale: "el-GR" }))).newPage();
    for (const path of paths) {
      const at = `[${width}px/${scale}×] ${path}`;
      await page.goto(`${BASE}${path}`);
      await page.getByRole("heading", { level: 1 }).first().waitFor({ timeout: 15000 }).catch(() => undefined);
      await settle(page, path);
      const look = await page.evaluate(() => ({
        sideways: document.documentElement.scrollWidth - window.innerWidth,
        primaries: [...document.querySelectorAll(".btn-primary")].filter((b) => b.offsetParent !== null).length,
        // Menu words never break in the middle (only «Μίλα με κάποιον» may take two lines, at the space).
        broken: [...document.querySelectorAll(".nav-word:not(.nav-word-two)")]
          .filter((w) => w.getBoundingClientRect().height > parseFloat(getComputedStyle(w).lineHeight) * 1.5).map((w) => w.textContent),
      }));
      if (look.sideways > 1) problems.push(`${at}: οριζόντιο scroll ${look.sideways}px`);
      if (look.broken.length) problems.push(`${at}: λέξη του μενού σπάει: ${look.broken.join(", ")}`);
      if (look.primaries > 1) problems.push(`${at}: ${look.primaries} κύρια κουμπιά (.btn-primary)`);
      if (width === 390) {
        // Motion: once, under 5 seconds (WCAG 2.2.2); the mascot never leaves its circle.
        const outside = [];
        for (let i = 0; i < 6; i++) {
          outside.push(...(await page.evaluate(() => [...document.querySelectorAll(".mascot-disc")].flatMap((disc) => {
            const d = disc.getBoundingClientRect();
            const m = disc.querySelector(".sb-mascot")?.getBoundingClientRect();
            if (!m) return ["χωρίς μασκότ"];
            const r = d.width / 2, cx = d.left + r, cy = d.top + d.height / 2;
            const corners = [[m.left, m.top], [m.right, m.top], [m.left, m.bottom], [m.right, m.bottom]];
            return corners.some(([x, y]) => Math.hypot(x - cx, y - cy) > r + 1) ? ["έξω από τον κύκλο"] : [];
          }))));
          await page.waitForTimeout(900);
        }
        if (outside.length) problems.push(`${at}: η μασκότ ${[...new Set(outside)].join(", ")}`);
        const running = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length);
        if (running) problems.push(`${at}: ${running} κινήσεις τρέχουν ακόμα μετά από 5 δευτερόλεπτα`);
      }
    }
    // The two dialogs are screens too.
    for (const [button, name] of [["Χρειάζομαι διάλειμμα!", "break"], ["Σταματάω για σήμερα", "stop"]]) {
      await page.goto(`${BASE}/sections/${study.id}`);
      try {
        await page.getByRole("button", { name: button }).click({ timeout: 8000 });
        await page.locator("dialog[open]").waitFor({ timeout: 8000 });
      } catch {
        problems.push(`[${width}px/${scale}×] «${button}»: δεν πατιέται (το κρύβει κάτι, π.χ. το κάτω μενού)`);
        continue;
      }
      await page.waitForTimeout(5200);
      const look = await page.evaluate(() => ({
        sideways: document.documentElement.scrollWidth - window.innerWidth,
        primaries: [...document.querySelectorAll("dialog[open] .btn-primary")].length,
        running: document.getAnimations().filter((a) => a.playState === "running").length,
      }));
      const at = `[${width}px/${scale}×] dialog ${name}`;
      if (look.sideways > 1) problems.push(`${at}: οριζόντιο scroll ${look.sideways}px`);
      if (look.primaries > 1) problems.push(`${at}: ${look.primaries} κύρια κουμπιά`);
      if (look.running) problems.push(`${at}: κινήσεις μετά από 5 δευτερόλεπτα`);
    }
    await page.context().close();
  }
  await browser.close();
  await api(`/supporters/${helper.id}`, "DELETE");
  await api("/settings", "PUT", settings);
}

const REDESIGN_ONLY = process.env.A11Y_REDESIGN_ONLY === "1";
const LAYOUT_ONLY = process.env.A11Y_LAYOUT_ONLY === "1" || REDESIGN_ONLY;
if (!LAYOUT_ONLY) {
  // A11Y_THEMES=dark,soft runs only those themes.
  const themes = process.env.A11Y_THEMES?.split(",") ?? ["normal", "contrast", "soft", "dark"];
  for (const theme of themes) {
    for (const device of ["phone", "laptop"]) await run(theme, device);
  }
}
if (!REDESIGN_ONLY) await layout();
await redesign();

let total = 0;
for (const r of results) {
  for (const v of r.violations) {
    total += 1;
    const where = v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ");
    console.log(`[${r.device}/${r.theme}] ${r.name}: ${v.id} (${v.impact}) ${v.help} -> ${v.nodes.length} × ${where}`);
  }
}
problems.forEach((p) => console.log(p));
notes.forEach((n) => console.log(`(σημείωση, όχι πρόβλημα) ${n}`));
console.log(`\n${results.length} οθόνες ελέγχθηκαν, ${total} προβλήματα axe, ${problems.length} προβλήματα ρυθμίσεων.`);
process.exit(total || problems.length ? 1 : 0);
