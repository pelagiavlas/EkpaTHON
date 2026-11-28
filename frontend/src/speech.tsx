// Read aloud with the Web Speech API, in Greek. One shared reader for the whole app,
// so "Άκου"/"Σταμάτα" always controls whatever is being read.
// Text is spoken sentence by sentence (long utterances get cut off in some browsers),
// and each piece says which element is being read, so it can be highlighted.

import {
  createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode,
} from "react";
import { useLocation } from "react-router-dom";
import { useSettings } from "./settings";

export interface SpeechPart {
  id?: string; // element to highlight while this part is read
  text: string;
}

const synth = (): SpeechSynthesis | null =>
  typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null;

// --- Greek voices and the student's choice (kept on this device) ---------------------------

export const VOICE_KEY = "studybuddy-voice";
export const TRY_PHRASE = "Γεια σου. Έτσι θα ακούς τα κείμενα.";
// Far enough apart to hear the difference (0.8 sounded almost like 1.0).
export const RATES = [
  { value: 0.7, label: "Πιο αργά" },
  { value: 1, label: "Κανονικά" },
  { value: 1.3, label: "Πιο γρήγορα" },
];

/** A saved speed from before (0.8, 1.2) becomes the nearest one there is now. */
function nearestRate(rate: unknown): number {
  if (typeof rate !== "number" || !Number.isFinite(rate) || rate < 0.5 || rate > 2) return 1;
  return RATES.reduce((best, r) => (Math.abs(r.value - rate) < Math.abs(best - rate) ? r.value : best), 1);
}

export interface VoicePrefs {
  voiceURI: string | null;
  rate: number;
}

/** Only voices that speak Greek ("el-GR", "el_GR", "EL"…), each once. */
export function greekVoices(all: SpeechSynthesisVoice[]): SpeechSynthesisVoice[] {
  const seen = new Set<string>();
  return all.filter((v) => {
    if (!v.lang.toLowerCase().startsWith("el") || seen.has(v.voiceURI)) return false;
    seen.add(v.voiceURI);
    return true;
  });
}

/** "Microsoft Stefanos - Greek (Greece)" -> "Microsoft Stefanos". */
export function voiceLabel(v: SpeechSynthesisVoice): string {
  return v.name.replace(/\s*[-–]\s*(Greek|Ελληνικά)(\s*\([^)]*\))?\s*$/i, "").trim() || v.name;
}

/** The saved voice if this device has it, else the first Greek voice (no error), else none. */
export function pickVoice(greek: SpeechSynthesisVoice[], voiceURI: string | null): SpeechSynthesisVoice | null {
  return greek.find((v) => v.voiceURI === voiceURI) ?? greek[0] ?? null;
}

export function readVoicePrefs(): VoicePrefs {
  try {
    const saved = JSON.parse(localStorage.getItem(VOICE_KEY) ?? "{}");
    return {
      voiceURI: typeof saved.voiceURI === "string" ? saved.voiceURI : null,
      rate: nearestRate(saved.rate),
    };
  } catch {
    return { voiceURI: null, rate: 1 };
  }
}

function writeVoicePrefs(prefs: VoicePrefs) {
  try {
    localStorage.setItem(VOICE_KEY, JSON.stringify(prefs));
  } catch {
    /* private mode: the choice lasts until the page closes */
  }
}

// "[[δείγματος|δείγμα]]" -> "δείγματος"
export function plainText(text: string): string {
  return text.replace(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g, "$1");
}

function sentences(text: string): string[] {
  return plainText(text)
    .split(/(?<=[.;!:])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

interface SpeechValue {
  supported: boolean;
  /** «Άκου» is shown: the student wants it and the device has a Greek voice. */
  enabled: boolean;
  speaking: boolean;
  currentId: string | undefined;
  hasGreek: boolean;
  voices: SpeechSynthesisVoice[];
  voice: SpeechSynthesisVoice | null;
  rate: number;
  setVoice: (voiceURI: string) => void;
  setRate: (rate: number) => void;
  /** Read with the chosen voice and rate, or with the ones given (for «Δοκίμασε»). */
  speak: (parts: SpeechPart[] | string, with_?: { voice?: SpeechSynthesisVoice }) => void;
  stop: () => void;
}

const SpeechContext = createContext<SpeechValue | null>(null);

export function SpeechProvider({ children }: { children: ReactNode }) {
  const { settings } = useSettings();
  const location = useLocation();
  const [speaking, setSpeaking] = useState(false);
  const [currentId, setCurrentId] = useState<string | undefined>();
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() => greekVoices(synth()?.getVoices() ?? []));
  const [prefs, setPrefs] = useState<VoicePrefs>(readVoicePrefs);
  const runId = useRef(0);
  // Chrome forgets an utterance nobody holds on to, and then its onend never comes: keep it.
  const current = useRef<SpeechSynthesisUtterance | null>(null);
  const voice = pickVoice(voices, prefs.voiceURI);
  const chosen = useRef({ voice, rate: prefs.rate });
  chosen.current = { voice, rate: prefs.rate };

  // Voices load later than the page. Safari does not always send voiceschanged, so look a few more times.
  useEffect(() => {
    const s = synth();
    if (!s) return;
    const check = () => setVoices(greekVoices(s.getVoices()));
    check();
    s.addEventListener("voiceschanged", check);
    let tries = 0;
    const poll = setInterval(() => {
      check();
      if (++tries >= 10 || s.getVoices().length) clearInterval(poll);
    }, 300);
    return () => {
      s.removeEventListener("voiceschanged", check);
      clearInterval(poll);
    };
  }, []);

  const stop = useCallback(() => {
    runId.current += 1;
    synth()?.cancel();
    current.current = null;
    setSpeaking(false);
    setCurrentId(undefined);
  }, []);

  // A new screen never keeps talking about the old one. Layout effect: it runs before
  // the new screen's own effects, so the new screen can still start reading itself.
  useLayoutEffect(() => stop(), [location.pathname, stop]);

  const speak = useCallback(
    (parts: SpeechPart[] | string, with_?: { voice?: SpeechSynthesisVoice }) => {
      const s = synth();
      if (!s) return;
      const busy = s.speaking || s.pending || current.current !== null;
      stop();
      const run = runId.current;
      const v = with_?.voice ?? chosen.current.voice;
      const rate = chosen.current.rate;
      const queue = (typeof parts === "string" ? [{ text: parts }] : parts).flatMap((p) =>
        sentences(p.text).map((text) => ({ id: p.id, text })),
      );
      // No Greek voice: say nothing rather than read Greek with the wrong pronunciation.
      if (!queue.length || !v) return;
      setSpeaking(true);
      const say = (i: number, again = false) => {
        if (run !== runId.current) return;
        if (i >= queue.length) {
          current.current = null;
          setSpeaking(false);
          setCurrentId(undefined);
          return;
        }
        const u = new SpeechSynthesisUtterance(queue[i].text);
        u.voice = v;
        u.lang = v.lang;
        u.rate = rate;
        u.onend = () => say(i + 1);
        u.onerror = (e) => {
          if (run !== runId.current) return;
          // Chrome sometimes cancels a sentence by itself right after cancel(): read it again once.
          const dropped = e.error === "interrupted" || e.error === "canceled";
          if (dropped && !again) setTimeout(() => say(i, true), 60);
          else say(i + 1);
        };
        current.current = u;
        setCurrentId(queue[i].id);
        s.resume(); // Chrome can stay "paused" and then swallows new speech
        s.speak(u);
      };
      // Right after cancel() Chrome may drop the next sentence: wait a moment, only if something was playing.
      if (busy) setTimeout(() => say(0), 60);
      else say(0);
    },
    [stop],
  );

  const setVoice = useCallback((voiceURI: string) => {
    setPrefs((p) => {
      const next = { ...p, voiceURI };
      writeVoicePrefs(next);
      return next;
    });
  }, []);
  const setRate = useCallback((rate: number) => {
    setPrefs((p) => {
      const next = { ...p, rate };
      writeVoicePrefs(next);
      return next;
    });
  }, []);

  const supported = synth() !== null;
  const value: SpeechValue = {
    supported,
    enabled: supported && settings.readAloud && voices.length > 0,
    speaking,
    currentId,
    hasGreek: voices.length > 0,
    voices,
    voice,
    rate: prefs.rate,
    setVoice,
    setRate,
    speak,
    stop,
  };
  return <SpeechContext.Provider value={value}>{children}</SpeechContext.Provider>;
}

export function useSpeech(): SpeechValue {
  const value = useContext(SpeechContext);
  if (!value) throw new Error("useSpeech outside SpeechProvider");
  return value;
}
