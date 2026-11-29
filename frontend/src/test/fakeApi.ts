import { vi } from "vitest";
import { ApiError } from "../api";

type Handler = unknown | ((body?: unknown) => unknown);

/** A fake server: `"POST /attempts/9/answer": {...}` or a function; an ApiError value is thrown. */
export function fakeApi(routes: Record<string, Handler>) {
  const call = async (method: string, path: string, body?: unknown) => {
    const key = `${method} ${path.split("?")[0]}`;
    if (!(key in routes)) {
      if (key === "GET /settings") return { onboarded: true, readAloud: false, autoRead: false };
      if (method !== "GET") return {};
      throw new ApiError(`no fake for ${key}`, 404);
    }
    const handler = routes[key];
    const value = typeof handler === "function" ? (handler as (b?: unknown) => unknown)(body) : handler;
    if (value instanceof ApiError) throw value;
    return value;
  };
  return {
    get: vi.fn((p: string) => call("GET", p)),
    post: vi.fn((p: string, b?: unknown) => call("POST", p, b)),
    put: vi.fn((p: string, b?: unknown) => call("PUT", p, b)),
    del: vi.fn((p: string) => call("DELETE", p)),
    upload: vi.fn((p: string, b?: unknown) => call("POST", p, b)),
  };
}

export const OFFLINE = new ApiError("Δεν βρίσκω την εφαρμογή στον υπολογιστή.", 0);

/** One open question at level 2, in section 1. */
export const questionRoutes = {
  "GET /sections/1/questions": {
    section_id: 1, course_id: 1, level: 2, exam: false, ask_strategy: false, last_strategy: null,
    review: { status: "reviewed", label: "Ελέγχθηκε από άνθρωπο." },
    questions: [{ id: 5, prompt: "Τι γίνεται με το διάστημα;", image: null, image_alt: null, mode: "open", options: [] }],
  },
  "GET /sections/1/study": {
    id: 1, number: "3.4", title: "Η επίδραση του μεγέθους", document_id: 1, document_title: "Κεφάλαιο 3",
    course_id: 1, course_name: "Στατιστική", position: 4, total: 4, prev_id: null, next_id: null, demo: false,
    support: { section_id: 1, level: 2, level_name: "Με μειωμένη εξωτερική καθοδήγηση", change: null, new_milestones: [] }, original: ["Το πρωτότυπο."],
    easy: { blocks: [{ type: "text", text: "Ρωτάμε πολλούς ανθρώπους." }], glossary: [], source: "fixture" },
    review: { status: "reviewed", label: "Ελέγχθηκε από άνθρωπο." },
  },
  "POST /questions/5/attempts": { attempt_id: 9, new_milestones: [] },
  "POST /attempts/9/answer": {
    outcome: "self_check", message: "Αυτό είναι το βασικό σημείο. Είναι κοντά σε αυτό που έγραψες;",
    key_point: "Το διάστημα μικραίνει.", done: false, new_milestones: [],
  },
};
