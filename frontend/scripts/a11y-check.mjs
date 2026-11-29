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
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.argv[2] ?? "http://127.0.0.1:8000";
const TONE = new RegExp([
  "[\\p{Script=Greek}]\\s*!",  // exclamation mark after Greek text
  "μην ξεχάσεις|[Ππ]ρέπει να",
  "(?:Δοκίμασε|Απάντησε|Γράψε|Διάβασε|Κάνε) τώρα|Τώρα (?:δοκίμασε|απάντησε|γράψε|διάβασε|κάνε)",
  "(?<!\\p{L})(?:σας|κάνατε|θέλετε|μπορείτε|Δείτε|Πατήστε|Επιλέξτε|Γράψτε|Διαβάστε|κάντε)(?!\\p{L})",
].join("|"), "u");
const SHOTS = process.argv[3];
const PDF = resolve(dirname(fileURLToPath(import.meta.url)), "../../backend/demo/kefalaio-3-diastima-empistosynis.pdf");
const TAGS = ["wcag2a", "wcag2aa", "wcag2aaa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const results = [];
const problems = [];

async function check(page, name, theme, device) {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(150);
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  results.push({ name, theme, device, violations });
  // Tone (docs/tone-review.md): no level numbers, diminutives or school phrasing; no exclamation
  // marks, no pressure, and always the singular.
  const text = await page.evaluate(() => document.body.innerText);
  const bad = text.match(/[Εε]πίπεδο\s*\d|χεράκ|Μαθαίνουμε/) ?? text.match(TONE);
  if (bad) problems.push(`[${device}/${theme}] ${name}: «${bad[0]}» στο κείμενο`);
  // Reflow (WCAG 1.4.10): no sideways scrolling, nothing cut off in the bottom menu.
  const overflow = await page.evaluate(() =>
    document.documentElement.scrollWidth > window.innerWidth + 1 ||
    [...document.querySelectorAll(".bottomnav a")].some((a) => a.scrollWidth > a.clientWidth + 1));
  if (overflow) problems.push(`[${device}/${theme}] ${name}: κείμενο που δεν χωράει (οριζόντιο scroll ή κομμένο μενού)`);
  // Knowledge is shown in words only: no numbers or percentages next to concepts.
  const concepts = await page.locator(".concepts").allInnerTexts();
  if (concepts.some((c) => /\d/.test(c))) problems.push(`[${device}/${theme}] ${name}: αριθμός σε λίστα εννοιών`);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${device}-${theme}-${name}.png`), fullPage: true });
}

async function api(path, method = "GET", body) {
  const r = await fetch(`${BASE}/api${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  return r.status === 204 ? null : r.json();
}

// The student never chooses a level: the checks put a section at a level with the demo-only reason.
const setLevel = (sectionId, level) => api(`/sections/${sectionId}/level?demo=true`, "POST", { level, reason: "demo" });

async function run(theme, device) {
  const settings = await api("/settings");
  const chosen = { ...settings, fontScale: 1.25, lineSpacing: 2, highContrast: theme === "contrast", autoRead: false, onboarded: true };
  await api("/settings", "PUT", chosen);

  const browser = await chromium.launch();
  const viewport = device === "phone" ? { width: 390, height: 844 } : { width: 1280, height: 900 };
  const context = await browser.newContext({ viewport, locale: "el-GR" });
  const page = await context.newPage();
  const go = async (path, name) => {
    await page.goto(`${BASE}${path}`);
    await check(page, name, theme, device);
  };

  // "Σήμερα" with the demo clock: before the 11:00 class, then after it. First use: the start question is a card.
  // First use: questions about reading and listening (only what helps; never level or diagnosis).
  // The answers are left as they are, so the theme of this run does not change.
  await api("/start?demo=true", "DELETE");
  await page.goto(`${BASE}/?demo=1`);
  await page.getByRole("heading", { level: 1, name: "Καλώς ήρθες" }).waitFor();
  await check(page, "welcome-intro", theme, device);
  await page.getByRole("button", { name: "Ξεκίνα" }).click();
  for (let i = 1; await page.getByText(/^Ερώτηση \d+ από \d+$/).isVisible().catch(() => false); i++) {
    await check(page, `welcome-question-${i}`, theme, device);
    const words = await page.evaluate(() => document.querySelector("main").innerText);
    const off = words.match(/επίπεδ|τρόπο μελέτης|γνώσ|διάγνω|αναπηρ/i);
    if (off) problems.push(`[${device}/${theme}] welcome-question-${i}: «${off[0]}»`);
    await page.getByRole("button", { name: "Συνέχεια", exact: true }).click();
  }
  await page.getByRole("heading", { level: 1, name: "Έτοιμο" }).waitFor();
  await check(page, "welcome-done", theme, device);
  await page.getByRole("button", { name: "Συνέχεια", exact: true }).click();
  await page.getByRole("heading", { level: 1, name: "Σήμερα" }).waitFor();
  await go("/?demo=1", "today-before");
  await page.getByRole("button", { name: "Μετά το μάθημα (13:00)" }).click();
  await page.waitForLoadState("networkidle");
  await check(page, "today-after", theme, device);
  const confirmYes = page.locator("section[aria-labelledby=card-after]").getByRole("button", { name: "Ναι", exact: true });
  if (await confirmYes.isVisible().catch(() => false)) {
    await confirmYes.click();
    await page.getByText("Αποθηκεύτηκε").waitFor();
    await check(page, "today-confirmed", theme, device);
  }
  await page.goto(`${BASE}/?demo=0`);
  await page.waitForFunction(() => sessionStorage.getItem("studybuddy-demo") === null);
  await go("/courses", "courses");
  await go("/courses/new", "new-course");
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

  // --- Level 1 (3.4): Easy-to-Read, explaining hints -------------------------------------------
  await setLevel(sec["3.4"], 1);
  await go(`/sections/${sec["3.4"]}`, "study-level1");
  if (await page.getByText("Προεπισκόπηση για την παρουσίαση").count()) {
    problems.push(`[${device}/${theme}] the level preview is on the page outside demo mode`);
  }
  await page.goto(`${BASE}/sections/${sec["3.4"]}?demo=1`);
  const preview = page.getByRole("group", { name: "Δες την ενότητα με άλλο τρόπο μελέτης" });
  await preview.getByRole("button", { name: "Από το πρωτότυπο" }).click();
  await check(page, "study-preview-original", theme, device);
  await page.goto(`${BASE}/?demo=0`);
  await page.waitForFunction(() => sessionStorage.getItem("studybuddy-demo") === null);
  await page.goto(`${BASE}/sections/${sec["3.4"]}/questions`);
  await page.getByRole("button", { name: "Βοήθεια" }).waitFor();
  await page.getByRole("button", { name: "Βοήθεια" }).click();
  await page.getByText("Υπόδειξη 1 από 4").waitFor();
  await page.getByRole("button", { name: "Βοήθεια" }).click();
  await page.getByText("Υπόδειξη 2 από 4").waitFor();
  await check(page, "question-level1-hints", theme, device);
  await page.getByRole("button", { name: "Το διάστημα μικραίνει" }).click();
  await page.getByText("Σωστά. Το βρήκες.").waitFor();
  await check(page, "question-level1-answered", theme, device);

  // --- 3.2 opens with the explanation of an automatic change (known concepts), then level 3 ----
  await page.goto(`${BASE}/sections/${sec["3.2"]}`);
  await page.getByRole("heading", { level: 1 }).waitFor();
  await check(page, "study-automatic-change", theme, device);
  await setLevel(sec["3.2"], 3);
  await page.reload();
  await page.locator(".level", { hasText: "Από το πρωτότυπο" }).first().waitFor();
  if (await page.getByRole("link", { name: "Άλλαξε τρόπο μελέτης" }).count()) {
    problems.push(`[${device}/${theme}] the student can still choose a level`);
  }
  await check(page, "study-level3-original-first", theme, device);

  // --- Level 3 (3.2): hints point into the original; pick the sentence ------------------------
  await page.goto(`${BASE}/sections/${sec["3.2"]}/questions`);
  await page.getByRole("heading", { level: 1, name: /Πριν τις ερωτήσεις|Ερώτηση 1/ }).waitFor();
  if (await page.getByRole("heading", { name: "Πριν τις ερωτήσεις" }).isVisible()) {
    await page.getByRole("button", { name: "Συνέχεια στις ερωτήσεις" }).click();
  }
  await page.getByRole("button", { name: "Βοήθεια" }).waitFor();
  for (const step of [1, 2, 3]) {
    await page.getByRole("button", { name: "Βοήθεια" }).click();
    await page.getByText(`Ψάξε στο κείμενο: βήμα ${step} από 3`).waitFor();
  }
  await check(page, "question-level3-pick", theme, device);
  await page.locator(".sentence-btn").nth(1).click();
  await page.getByText("Δεν είναι αυτή.", { exact: false }).waitFor();
  await page.locator(".sentence-btn").nth(0).click();
  await page.getByText("Τη βρήκες. Θες να απαντήσεις").waitFor();
  await check(page, "question-level3-found", theme, device);
  await page.getByLabel("Γράψε την απάντησή σου με δικά σου λόγια").fill("ένα εύρος τιμών");
  await page.getByRole("button", { name: "Στείλε την απάντηση" }).click();
  await page.getByText("Σωστά. Το βρήκες.").waitFor();
  await check(page, "question-level3-answered", theme, device);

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

  // --- Accessibility settings are the same at every support level ------------------------------
  const looks = [];
  for (const level of [1, 2, 3, 4]) {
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
  if (JSON.stringify(saved) !== JSON.stringify(chosen)) problems.push(`[${device}/${theme}] settings changed: ${JSON.stringify(saved)}`);
  await setLevel(sec["3.4"], 1);

  // «Δεν ξέρω αυτή τη λέξη», «Κάτι δεν μου φαίνεται σωστό», «Οι λέξεις μου»
  await page.goto(`${BASE}/sections/${sec["3.4"]}`);
  await page.getByRole("button", { name: "Δεν ξέρω μια λέξη" }).click();
  await check(page, "word-picker", theme, device);
  await page.getByRole("button", { name: "δείγματος", exact: true }).first().click();
  await page.getByText("ένα μικρό μέρος του πληθυσμού", { exact: false }).first().waitFor();
  await check(page, "word-explained", theme, device);
  await page.getByRole("button", { name: "Κάτι δεν μου φαίνεται σωστό" }).click();
  await check(page, "report-form", theme, device);
  await go("/words", "my-words");

  // «Μίλα με κάποιον»: information only. It may read the features and the active supporters,
  // and nothing else: no request records that it was opened. Calm colours: nothing red.
  const helper = await api("/supporters", "POST", { name: "Βοηθός" });
  const calls = [];
  const allowed = /\/api\/(features|supporters)(\?|$)/;
  const watch = (r) => {
    if (r.url().includes("/api/") && (r.method() !== "GET" || !allowed.test(r.url()))) calls.push(`${r.method()} ${r.url()}`);
  };
  await page.goto(`${BASE}/`);
  await page.waitForLoadState("networkidle");
  page.on("request", watch);
  await page.getByRole("link", { name: "Μίλα με κάποιον" }).first().click();
  await page.getByRole("heading", { level: 1, name: "Μίλα με κάποιον" }).waitFor();
  await page.getByRole("heading", { level: 2, name: "Ο υποστηρικτής σου" }).waitFor();
  await page.waitForLoadState("networkidle");
  page.off("request", watch);
  if (calls.length) problems.push(`[${device}/${theme}] help-now made requests: ${calls.join(", ")}`);
  const focused = await page.evaluate(() => document.activeElement?.tagName);
  if (focused !== "H1") problems.push(`[${device}/${theme}] help-now: focus is not on the title (${focused})`);
  const red = await page.evaluate(() => [...document.querySelectorAll("main *")].some((el) => {
    const cs = getComputedStyle(el);
    return [cs.borderTopColor, cs.backgroundColor].some((c) => c === "rgb(138, 28, 18)" || c === "rgb(253, 236, 234)");
  }));
  if (red) problems.push(`[${device}/${theme}] help-now: red frame or background`);
  await check(page, "help-now", theme, device);
  await api(`/supporters/${helper.id}`, "DELETE");

  // The start guide, from the first-use card on «Σήμερα».
  await page.goto(`${BASE}/`);
  await page.locator("section[aria-labelledby=card-start]").getByRole("button", { name: "Ναι", exact: true }).click();
  await page.getByRole("heading", { level: 2, name: "Πώς θέλεις να βλέπεις τα γράμματα" }).waitFor();
  await check(page, "start-1-settings", theme, device);
  const next = page.getByRole("button", { name: "Επόμενο βήμα" });
  await next.click();
  await page.getByRole("heading", { name: "Τι είναι η περίληψη" }).waitFor();
  await check(page, "start-2-text", theme, device);
  await next.click();
  await page.getByRole("button", { name: "Βοήθεια" }).click();
  await page.getByRole("button", { name: "Όλες τις λεπτομέρειες" }).click();
  await page.getByText("Όχι ακόμα").waitFor();
  await check(page, "start-3-try-again", theme, device);
  await page.getByRole("button", { name: "Μόνο τα πιο σημαντικά" }).click();
  await page.getByText("Σωστά").waitFor();
  await check(page, "start-3-right", theme, device);
  await next.click();
  await check(page, "start-4-supporter", theme, device);
  await go("/", "today-start-continue");
  await page.getByRole("button", { name: "Δεν τον χρειάζομαι πια" }).click();
  await page.getByText("ο οδηγός είναι στις Ρυθμίσεις").waitFor();
  await check(page, "today-start-closed", theme, device);

  // «Κοινότητα» (demo only): rules and pseudonym, a post with a phone number (second yes),
  // reply and report (when there are posts from others, e.g. after seed_demo), a milestone with preview,
  // and the moderator's tab in /review.
  await go("/community?demo=1", "community-welcome");
  if (!(await page.locator(".bottomnav").getByText("Κοινότητα").isVisible())) problems.push(`[${device}/${theme}] demo: no «Κοινότητα» in the menu`);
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
  const replyButton = page.getByRole("button", { name: /^Απάντησε/ }).first();
  if (await replyButton.isVisible().catch(() => false)) {
    await replyButton.click();
    await check(page, "community-reply-form", theme, device);
    await page.getByRole("button", { name: "Άκυρο" }).click();
  }
  const reportButton = page.getByRole("button", { name: /^Ανέφερε/ }).first();
  if (await reportButton.isVisible().catch(() => false)) {
    await reportButton.click();
    await page.getByText("κρύφτηκε για σένα").waitFor();
    await check(page, "community-reported", theme, device);
  }
  await go("/community/milestone", "milestone-choose");
  const firstMilestone = page.getByRole("radio").first();
  if (await firstMilestone.isVisible().catch(() => false)) {
    await firstMilestone.check();
    await page.getByRole("button", { name: "Δες πώς θα φαίνεται" }).click();
    await page.getByRole("heading", { name: "Έτσι θα το δουν οι άλλοι" }).waitFor();
    await check(page, "milestone-preview", theme, device);
    await page.getByRole("button", { name: "Ναι, μοιράσου το" }).click();
    await page.getByText("Στάλθηκε για έγκριση").waitFor();
    await check(page, "milestone-shared", theme, device);
  }
  await go("/review?demo=1&tab=community", "review-community");
  const approve = page.getByRole("button", { name: /^Εγκρίνω/ }).first();
  if (await approve.isVisible().catch(() => false)) {
    await approve.click();
    await page.getByText("Εγκρίθηκε.").waitFor();
    await check(page, "review-community-approved", theme, device);
  }

  await go("/review?demo=1", "review");
  await page.goto(`${BASE}/?demo=0`);
  await page.waitForFunction(() => sessionStorage.getItem("studybuddy-demo") === null);
  // Outside demo mode the community does not exist: not in the menu, and the server says no.
  await go("/community", "community-off");
  if (await page.locator(".bottomnav").getByText("Κοινότητα").count()) problems.push(`[${device}/${theme}] «Κοινότητα» in the menu outside demo`);
  const off = await fetch(`${BASE}/api/forum/posts`);
  if (off.status !== 403) problems.push(`[${device}/${theme}] /api/forum/posts answered ${off.status} outside demo`);

  await go("/progress", "progress");
  await go("/settings", "settings");
  await go("/settings/text", "settings-text");
  await go("/settings/sound", "settings-sound");
  await go("/accessibility", "statement");
  const supporter = await api("/supporters", "POST", { name: "Έλεγχος", scope: "section" });
  await go("/settings/supporter", "supporter");
  await go(`/shared/${supporter.token}`, "shared-section");
  await api(`/supporters/${supporter.id}/ask-now?demo=true`, "POST");
  await go("/", "today-supporter-question");
  await page.locator(`section[aria-labelledby=card-supporter-${supporter.id}]`).getByRole("button", { name: "Μόνο ανά μάθημα" }).click();
  await page.getByText("βλέπει μόνο πόση βοήθεια").waitFor();
  await check(page, "today-supporter-less", theme, device);
  await go(`/shared/${supporter.token}`, "shared-course");
  await page.goto(`${BASE}/settings/supporter`);
  await page.getByRole("button", { name: "Σταμάτα την πρόσβαση για «Έλεγχος»" }).click();
  await page.getByText("Ο σύνδεσμος δεν δουλεύει πια").waitFor();
  await check(page, "supporter-revoked", theme, device);
  await go("/nothing-here", "not-found");

  await browser.close();
  await api("/settings", "PUT", { ...settings, onboarded: true });
}

for (const theme of ["normal", "contrast"]) {
  for (const device of ["phone", "laptop"]) await run(theme, device);
}

let total = 0;
for (const r of results) {
  for (const v of r.violations) {
    total += 1;
    const where = v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ");
    console.log(`[${r.device}/${r.theme}] ${r.name}: ${v.id} (${v.impact}) ${v.help} -> ${v.nodes.length} × ${where}`);
  }
}
problems.forEach((p) => console.log(p));
console.log(`\n${results.length} οθόνες ελέγχθηκαν, ${total} προβλήματα axe, ${problems.length} προβλήματα ρυθμίσεων.`);
process.exit(total || problems.length ? 1 : 0);
