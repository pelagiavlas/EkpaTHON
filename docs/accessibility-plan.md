# Study Buddy: Accessibility Plan

WCAG 2.1/2.2 AA and AAA review of the frontend · 28 November 2026

## Summary

The app already has 7:1 text contrast, 44 px buttons, a skip link, focus moved to each screen's heading,
native radios in Settings, a number table under the chart, glossary text next to hard words, `lang="el"` and
no time limits. `npm run a11y` reports 0 axe violations.

Automated tools like axe find only about a third of accessibility problems. A review of the code of every
screen found the rest: focus lost when a button disappears, status messages that screen readers never read,
the app's voice talking over screen readers, layout problems at high zoom, no Windows High Contrast support,
and some AAA gaps in presentation and language.

### Decisions

- **Auto-read** is off by default. The first-use tip asks whether to read each screen aloud.
- **Tests:** pytest for every backend change. Vitest component tests only for items 1, 2 and 9.
  Everything else is checked by extending `frontend/scripts/a11y-check.mjs` (reflow, text spacing, forced colors).
- **Method:** every fix starts with a failing test, then the smallest change that passes, then clean-up.
- **Patterns for all new screens and buttons:** `announce()` for status messages, focus on the screen title,
  `OptionGroup` with native radios for choices, `Notice` for errors, no `aria-pressed` on buttons that are not toggles.

### Changes since the review

The code changed after the review (new «Σήμερα» screen, eClass courses, levels per section):

- The first-run questionnaire (`Welcome.tsx`) was replaced by a short tip (`FirstTip` in `Courses.tsx`).
  Item 3 adds its question there. The Welcome part of item 8 no longer applies.
- `aria-pressed` in `Today.tsx` and `Study.tsx` is on real toggles and stays. Only «Άκου/Σταμάτα» loses it.

## Must fix: WCAG AA

| # | Problem | WCAG | Fix |
|---|---|---|---|
| 1 | **Focus is lost** when the pressed button disappears: «Άνοιξε την ενότητα», «Ναι, δείξε μου την ενότητα», «Κλείσε την ενότητα», «Θέλω να διαλέξω άλλο», «Ανέβασε» (disabled while uploading). | 2.4.3, 2.4.7 | Focus the section heading when it opens, return focus when it closes. Focus the level-choice legend. Upload uses `aria-disabled` + a guard. |
| 2 | **Status messages are not announced.** A `role="status"` element that appears already holding its text is usually not read. Repeated text is not re-announced. | 4.1.3 | `announce(text)` helper with one live region that is always on the page. Keep `role="alert"` for errors. |
| 3 | **The app's voice and the screen reader talk at the same time.** Auto-read is on by default and never asked about. | 1.4.2, COGA | `autoRead` defaults to false. The first-use tip asks «Να διαβάζει μόνο του κάθε νέα οθόνη;». |
| 4 | **The chart pop-up shows only on mouse hover**, Escape doesn't close it, and it is cut off on narrow screens. | 1.4.13, 1.4.10 | Close on Escape, keep it inside the chart box. The number table stays the keyboard route. |
| 5 | **Reflow at high zoom:** the sticky top bar and fixed bottom menu take most of a short screen. | 1.4.10, 2.4.11 | On short screens they become `position: static`. |
| 6 | **Chart text does not resize** (fixed px inside a scaled SVG). | 1.4.4 | Labels move out of the SVG into HTML sized in rem. |
| 7 | **No Windows High Contrast (forced colors) support.** Selected toggles look unselected; SVG shapes may disappear. | 1.4.1, 1.4.11 | `@media (forced-colors: active)` rules with system colours; a visible ✓ on selected toggles. |
| 8 | **Confusing names for screen readers:** «Σταμάτα» announced as "pressed"; supporter rows with identically named buttons. | 4.1.2, 2.4.6 | Remove `aria-pressed` from Άκου/Σταμάτα; hidden «για {name}» on supporter buttons. |
| 9 | **Errors hidden or wrong:** revoke reports success on failure; self-check, explanation and strategy fail silently; the answer box doesn't expose its error. | 3.3.1, 3.3.3 | Catch errors and show `Notice`; success only after the server confirms; `aria-invalid` + `aria-describedby`. |
| 10 | **The formula is marked as English**, so Greek letters are read with an English voice. | 3.1.2 | Remove `lang="en"`. |
| 11 | **A question image can lack a description** and silently becomes decorative. | 1.1.1 | Backend validator: `image` requires `image_alt`. |

## Extra: WCAG AAA

| # | Problem | WCAG | Fix |
|---|---|---|---|
| 12 | Only normal or high contrast. | 1.4.8 | «Απαλό» and «Σκούρο» colour themes, each checked for 7:1. |
| 13 | Easy-to-read paragraphs sit very close together. | 1.4.8 | Paragraph spacing that grows with the line-spacing setting. |
| 14 | Short month names («28 Νοε»). | 3.1.4, 3.1.5 | Full month names. |
| 15 | Question screens don't name their section; the bottom menu marks nothing as current while studying. | 2.4.8 | Section name in the title; `aria-current` on «Μαθήματα». |
| 16 | Decimals like «1,3 υποδείξεις ανά ερώτηση». | 3.1.5, COGA | Rounded plain words; exact numbers stay in the table. |

## Not covered by code

Screen-reader passes (NVDA, VoiceOver, TalkBack), a review of the easy-to-read wording, and testing with
students. These stay in [accessibility-checklist.md](accessibility-checklist.md).

## Order of work

1. Fix: open answers after the key point is shown (self-check).
2. AA items 10, 8, 11, 3, 2, 9, 1.
3. Mentor feedback: `review_status` and labels, «Κάτι δεν μου φαίνεται σωστό», «Δεν ξέρω αυτή τη λέξη», «Χρειάζομαι να μιλήσω με κάποιον».
4. AA items 5, 7, 4, 6.
5. AAA items 14, 16, 15.
6. *(after approval)* AAA items 12, 13.
7. *(after approval)* Onboarding with a supporter, «Σήμερα» screen, review queue.
8. *(after approval)* LLMProvider, notifications and forum.

Each step ends with all tests, `npm run build`, `npm run a11y` and a commit. The accessibility statement and
the checklist say only what is actually true; no claim of full AAA conformance.
Before a presentation: `python -m scripts.seed_demo --reset` (the a11y check answers questions).
