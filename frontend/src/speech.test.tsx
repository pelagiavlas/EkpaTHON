import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderApp, liveRegion } from "./test/render";
import { fakeApi, questionRoutes } from "./test/fakeApi";
import { Route, Routes } from "react-router-dom";
import { greekVoices, pickVoice, readVoicePrefs, voiceLabel, VOICE_KEY } from "./speech";
import { Screen } from "./components/Screen";

const server = vi.hoisted(() => ({ api: null as unknown }));
vi.mock("./api", async (original) => {
  const real = await original<typeof import("./api")>();
  return { ...real, get api() { return server.api; } };
});

type Voice = Pick<SpeechSynthesisVoice, "name" | "lang" | "voiceURI" | "default" | "localService">;
const voice = (name: string, lang: string, voiceURI = name): Voice => ({ name, lang, voiceURI, default: false, localService: true });

const MELINA = voice("Melina", "el-GR");
const STEFANOS = voice("Microsoft Stefanos - Greek (Greece)", "el-GR", "ms-stefanos");
const SAMANTHA = voice("Samantha", "en-US");

class FakeUtterance {
  text: string;
  voice: Voice | null = null;
  rate = 1;
  lang = "";
  onend: (() => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  constructor(text: string) {
    this.text = text;
  }
}

/** A browser's speechSynthesis: keeps what was said; the test decides when each sentence ends. */
class FakeSynth extends EventTarget {
  voices: Voice[] = [];
  said: FakeUtterance[] = [];
  speaking = false;
  paused = false;
  resume = vi.fn(() => { this.paused = false; });
  getVoices() {
    return this.voices;
  }
  speak(u: FakeUtterance) {
    if (this.paused) return; // Chrome: a paused synth swallows new speech until resume()
    this.said.push(u);
    this.speaking = true;
  }
  cancel() {
    this.speaking = false;
  }
  /** The sentence being read now ends normally. */
  finish() {
    this.speaking = false;
    act(() => this.said.at(-1)!.onend?.());
  }
  texts() {
    return this.said.map((u) => u.text);
  }
}

let synth: FakeSynth;
const settings = { onboarded: true, readAloud: true, autoRead: false, fontScale: 1, lineSpacing: 1.6 };

beforeEach(() => {
  synth = new FakeSynth();
  Object.assign(window, { speechSynthesis: synth, SpeechSynthesisUtterance: FakeUtterance });
  localStorage.clear();
  server.api = fakeApi({ "GET /settings": settings });
});
afterEach(() => {
  vi.useRealTimers();
});

const wait = () => act(() => new Promise((r) => setTimeout(r, 200)));

describe("only Greek voices", () => {
  it("keeps voices whose language starts with el, in any spelling, once each", () => {
    const all = [MELINA, SAMANTHA, voice("Google Ελληνικά", "el_GR"), voice("Nikos", "EL-gr"), { ...MELINA }];
    expect(greekVoices(all as SpeechSynthesisVoice[]).map((v) => v.name)).toEqual(["Melina", "Google Ελληνικά", "Nikos"]);
  });

  it("shows a voice's name without «- Greek (Greece)»", () => {
    expect(voiceLabel(STEFANOS as SpeechSynthesisVoice)).toBe("Microsoft Stefanos");
    expect(voiceLabel(voice("Microsoft Athina Online (Natural) - Greek (Greece)", "el-GR") as SpeechSynthesisVoice))
      .toBe("Microsoft Athina Online (Natural)");
    expect(voiceLabel(MELINA as SpeechSynthesisVoice)).toBe("Melina");
  });
});

describe("the chosen voice", () => {
  it("falls back to the first Greek voice when the saved one is not on this device", () => {
    const greek = [MELINA, STEFANOS] as SpeechSynthesisVoice[];
    expect(pickVoice(greek, "ms-stefanos")?.name).toBe(STEFANOS.name);
    expect(pickVoice(greek, "gone-voice")?.name).toBe("Melina");
    expect(pickVoice([], "ms-stefanos")).toBeNull();
  });

  it("an older saved speed becomes the nearest new one", () => {
    localStorage.setItem(VOICE_KEY, JSON.stringify({ voiceURI: "x", rate: 0.8 }));
    expect(readVoicePrefs().rate).toBe(0.7);
    localStorage.setItem(VOICE_KEY, JSON.stringify({ voiceURI: "x", rate: 1.2 }));
    expect(readVoicePrefs().rate).toBe(1.3);
  });

  it("reads safe defaults when storage fails or holds something odd", () => {
    const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("private mode"); });
    expect(readVoicePrefs()).toEqual({ voiceURI: null, rate: 1 });
    get.mockRestore();
    localStorage.setItem(VOICE_KEY, JSON.stringify({ voiceURI: "x", rate: 7 }));
    expect(readVoicePrefs()).toEqual({ voiceURI: "x", rate: 1 });
  });

  it("uses the first Greek voice, with no error, when the saved voice is missing", async () => {
    synth.voices = [SAMANTHA, MELINA, STEFANOS];
    localStorage.setItem(VOICE_KEY, JSON.stringify({ voiceURI: "gone-voice", rate: 1.3 }));
    const user = userEvent.setup();
    renderApp(<Screen title="Δείγμα">x</Screen>);
    await user.click(await screen.findByRole("button", { name: "Άκου" }));
    await wait();
    expect(synth.said[0].voice?.name).toBe("Melina");
    expect(synth.said[0].rate).toBe(1.3);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("no Greek voice on the device", () => {
  it("hides «Άκου» instead of reading with the wrong pronunciation", async () => {
    synth.voices = [SAMANTHA];
    renderApp(<Screen title="Δείγμα">x</Screen>);
    await wait();
    expect(screen.queryByRole("button", { name: "Άκου" })).toBeNull();
  });

  it("says so in Settings → Φωνή", async () => {
    synth.voices = [SAMANTHA];
    const { SettingsVoice } = await import("./screens/Settings");
    renderApp(<SettingsVoice />);
    expect(await screen.findByText(
      "Η συσκευή σου δεν έχει ελληνική φωνή. Μπορείς να προσθέσεις μία από τις ρυθμίσεις της συσκευής.",
    )).toBeTruthy();
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
  });

  it("shows «Άκου» once the voices arrive later (voiceschanged)", async () => {
    renderApp(<Screen title="Δείγμα">x</Screen>);
    await wait();
    expect(screen.queryByRole("button", { name: "Άκου" })).toBeNull();
    synth.voices = [MELINA];
    act(() => { synth.dispatchEvent(new Event("voiceschanged")); });
    expect(await screen.findByRole("button", { name: "Άκου" })).toBeTruthy();
  });
});

describe("Settings → Φωνή", () => {
  it("lists the Greek voices as radios, each with its own «Δοκίμασε», and saves the choice on the device", async () => {
    synth.voices = [MELINA, SAMANTHA, STEFANOS];
    const { SettingsVoice } = await import("./screens/Settings");
    const user = userEvent.setup();
    renderApp(<SettingsVoice />);
    const voices = await screen.findByRole("group", { name: "Φωνή" });
    const radios = Array.from(voices.querySelectorAll('input[type="radio"]')) as HTMLInputElement[];
    expect(radios.map((r) => r.labels?.[0]?.textContent?.trim())).toEqual(["Melina", "Microsoft Stefanos"]);
    expect(radios[0].checked).toBe(true);

    await user.click(screen.getByRole("button", { name: "Δοκίμασε τη φωνή Microsoft Stefanos" }));
    await wait();
    expect(synth.said.at(-1)!.text).toBe("Γεια σου.");
    expect(synth.said.at(-1)!.voice?.voiceURI).toBe("ms-stefanos");

    await user.click(screen.getByRole("radio", { name: "Microsoft Stefanos" }));
    expect(JSON.parse(localStorage.getItem(VOICE_KEY)!).voiceURI).toBe("ms-stefanos");
    await vi.waitFor(() => expect(liveRegion().textContent).toBe("Αποθηκεύτηκε."));
    expect(document.querySelectorAll("[aria-pressed]")).toHaveLength(0);
  });

  it("offers three speeds and «Δοκίμασε την ταχύτητα» reads at the chosen one", async () => {
    synth.voices = [MELINA];
    const { SettingsVoice } = await import("./screens/Settings");
    const user = userEvent.setup();
    renderApp(<SettingsVoice />);
    const speeds = await screen.findByRole("group", { name: "Ταχύτητα" });
    const labels = Array.from(speeds.querySelectorAll("label")).map((l) => l.textContent?.trim());
    expect(labels).toEqual(["Πιο αργά", "Κανονικά", "Πιο γρήγορα"]);
    expect(screen.getByRole("radio", { name: "Κανονικά" })).toHaveProperty("checked", true);
    await user.click(screen.getByRole("radio", { name: "Πιο αργά" }));
    await user.click(screen.getByRole("button", { name: "Δοκίμασε την ταχύτητα" }));
    await wait();
    expect(synth.said.at(-1)!.rate).toBe(0.7); // clearly slower than «Κανονικά» (1.0)
    expect(JSON.parse(localStorage.getItem(VOICE_KEY)!).rate).toBe(0.7);
  });
});

describe("reading works in real browsers", () => {
  it("reads every sentence, one after the other", async () => {
    synth.voices = [MELINA];
    const user = userEvent.setup();
    renderApp(<Screen title="Δείγμα" listen={[{ text: "Πρώτη. Δεύτερη. Τρίτη." }]}>x</Screen>);
    await user.click(await screen.findByRole("button", { name: "Άκου" }));
    await wait();
    synth.finish();
    synth.finish();
    expect(synth.texts()).toEqual(["Πρώτη.", "Δεύτερη.", "Τρίτη."]);
    synth.finish();
    expect(await screen.findByRole("button", { name: "Άκου" })).toBeTruthy();
  });

  it("a sentence cancelled by the browser itself is read again, not skipped", async () => {
    synth.voices = [MELINA];
    const user = userEvent.setup();
    renderApp(<Screen title="Δείγμα" listen={[{ text: "Πρώτη. Δεύτερη." }]}>x</Screen>);
    await user.click(await screen.findByRole("button", { name: "Άκου" }));
    await wait();
    act(() => synth.said[0].onerror?.({ error: "interrupted" }));
    await wait();
    expect(synth.texts()).toEqual(["Πρώτη.", "Πρώτη."]);
  });

  it("a synth left paused by the browser is resumed before speaking", async () => {
    synth.voices = [MELINA];
    synth.paused = true;
    const user = userEvent.setup();
    renderApp(<Screen title="Δείγμα">x</Screen>);
    await user.click(await screen.findByRole("button", { name: "Άκου" }));
    await wait();
    expect(synth.resume).toHaveBeenCalled();
    expect(synth.texts()).toEqual(["Δείγμα"]);
  });
});

describe("other «Άκου» buttons follow the same rule", () => {
  const listenedLastTime = (strategy: { choice: string; label: string }) => {
    const routes = Object.fromEntries(Object.entries(questionRoutes)) as Record<string, unknown>;
    const questions = routes["GET /sections/1/questions"] as Record<string, unknown>;
    return { ...routes, "GET /settings": settings, "GET /sections/1/questions": { ...questions, last_strategy: strategy } };
  };

  it("«Άκου το κείμενο» is there with a Greek voice and gone without one", async () => {
    const { QuestionsScreen } = await import("./screens/Questions");
    const page = <Routes><Route path="/sections/:id/questions" element={<QuestionsScreen />} /></Routes>;
    server.api = fakeApi(listenedLastTime({ choice: "listen", label: "Να ακούσω το κείμενο" }));

    synth.voices = [MELINA];
    const first = renderApp(page, "/sections/1/questions");
    expect(await screen.findByRole("button", { name: "Άκου το κείμενο" })).toBeTruthy();
    first.unmount();

    synth.voices = [SAMANTHA];
    renderApp(page, "/sections/1/questions");
    await screen.findByText("Την προηγούμενη φορά σε βοήθησε:", { exact: false });
    expect(screen.queryByRole("button", { name: "Άκου το κείμενο" })).toBeNull();
  });
});
