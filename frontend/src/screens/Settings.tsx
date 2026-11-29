import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Accessibility, AudioLines, Check, ChevronRight, Contrast, Footprints, MessageCircleQuestion, Type, UserRound, Users, Volume2,
  type LucideIcon,
} from "lucide-react";
import { Screen } from "../components/Screen";
import { Notice } from "../components/common";
import { OptionGroup, onOff } from "../components/OptionGroup";
import { useSettings } from "../settings";
import { RATES, TRY_PHRASE, useSpeech, voiceLabel } from "../speech";
import { announce } from "../announce";
import type { Settings } from "../types";

const MENU: { to: string; label: string; icon: LucideIcon }[] = [
  { to: "/settings/text", label: "Γράμματα και διάστιχο", icon: Type },
  { to: "/settings/colors", label: "Χρώματα και αντίθεση", icon: Contrast },
  { to: "/settings/sound", label: "Ανάγνωση φωναχτά", icon: Volume2 },
  { to: "/settings/voice", label: "Φωνή", icon: AudioLines },
  { to: "/settings/motion", label: "Κίνηση", icon: Footprints },
  { to: "/settings/supporter", label: "Υποστηρικτής", icon: UserRound },
  { to: "/welcome", label: "Οι πρώτες ερωτήσεις, από την αρχή", icon: MessageCircleQuestion },
  { to: "/setup-together", label: "Ρύθμιση μαζί με κάποιον", icon: Users },
  { to: "/accessibility", label: "Δήλωση προσβασιμότητας", icon: Accessibility },
];

export function SettingsHome() {
  return (
    <Screen title="Ρυθμίσεις" back="/">
      <p>Διάλεξε τι θέλεις να αλλάξεις. Οι αλλαγές γίνονται αμέσως.</p>
      <ul className="cards">
        {MENU.map(({ to, label, icon: Icon }) => (
          <li key={to}>
            <Link className="card card-link" to={to}>
              <Icon aria-hidden="true" className="course-icon" />
              <span className="card-body">
                <span className="card-title">{label}</span>
              </span>
              <ChevronRight aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </Screen>
  );
}

function useSaved() {
  const { settings, update } = useSettings();
  const [saved, setSaved] = useState(false);
  const change = async (changes: Partial<Settings>) => {
    setSaved(false);
    await update(changes);
    setSaved(true);
  };
  const status = (
    <p className="saved" role="status">
      {saved && (
        <>
          <Check aria-hidden="true" /> Αποθηκεύτηκε.
        </>
      )}
    </p>
  );
  return { settings, change, status };
}

export function SettingsText() {
  const { settings, change, status } = useSaved();
  return (
    <Screen title="Γράμματα και διάστιχο" back="/settings">
      <OptionGroup legend="Μέγεθος γραμμάτων" name="font" value={settings.fontScale} onChange={(v) => change({ fontScale: v })}
        options={[
          { value: 1, label: "Κανονικά" },
          { value: 1.25, label: "Μεγάλα" },
          { value: 1.5, label: "Πολύ μεγάλα" },
          { value: 1.75, label: "Τεράστια" },
        ]} />
      <OptionGroup legend="Χώρος ανάμεσα στις γραμμές" name="spacing" value={settings.lineSpacing} onChange={(v) => change({ lineSpacing: v })}
        options={[
          { value: 1.6, label: "Κανονικός" },
          { value: 2, label: "Περισσότερος" },
          { value: 2.4, label: "Πολύς" },
        ]} />
      {status}
    </Screen>
  );
}

export function SettingsColors() {
  const { settings, change, status } = useSaved();
  return (
    <Screen title="Χρώματα και αντίθεση" back="/settings">
      <OptionGroup legend="Χρώματα" name="theme" value={settings.colorTheme} onChange={(v) => change({ colorTheme: v })}
        options={[
          { value: "light", label: "Φωτεινά: άσπρο φόντο, σκούρα γράμματα" },
          { value: "soft", label: "Απαλά: κρεμ φόντο, σκούρα γράμματα" },
          { value: "dark", label: "Σκούρα: σκούρο γκρι φόντο, ανοιχτά γράμματα" },
        ]} />
      <OptionGroup legend="Έντονη αντίθεση: μαύρο φόντο, άσπρα και κίτρινα γράμματα" name="contrast" value={settings.highContrast}
        onChange={(v) => change({ highContrast: v })} options={onOff} />
      <p>Αν διαλέξεις έντονη αντίθεση, αυτή ισχύει αντί για τα χρώματα από πάνω.</p>
      {status}
    </Screen>
  );
}

export function SettingsMotion() {
  const { settings, change, status } = useSaved();
  return (
    <Screen title="Κίνηση" back="/settings">
      <OptionGroup legend="Λιγότερη κίνηση στην οθόνη" name="motion" value={settings.reducedMotion}
        onChange={(v) => change({ reducedMotion: v })} options={onOff} />
      <p>Η εφαρμογή δεν έχει κινούμενα σχέδια. Με αυτή τη ρύθμιση σταματούν και οι μικρές μεταβάσεις.</p>
      {status}
    </Screen>
  );
}

export const NO_GREEK_VOICE = "Η συσκευή σου δεν έχει ελληνική φωνή. Μπορείς να προσθέσεις μία από τις ρυθμίσεις της συσκευής.";

function NoVoice() {
  const speech = useSpeech();
  if (!speech.supported) {
    return <Notice tone="calm"><p>Αυτός ο browser δεν μπορεί να διαβάσει φωναχτά. Δοκίμασε Chrome, Edge ή Safari.</p></Notice>;
  }
  if (!speech.hasGreek) return <Notice tone="calm"><p>{NO_GREEK_VOICE}</p></Notice>;
  return null;
}

export function SettingsSound() {
  const { settings, change, status } = useSaved();
  return (
    <Screen title="Ανάγνωση φωναχτά" back="/settings">
      <NoVoice />
      <OptionGroup legend="Να εμφανίζεται το κουμπί «Άκου»;" name="read" value={settings.readAloud}
        onChange={(v) => change({ readAloud: v })} options={onOff} />
      <OptionGroup legend="Να διαβάζει μόνο του κάθε νέα οθόνη;" name="auto" value={settings.autoRead}
        onChange={(v) => change({ autoRead: v })} options={onOff} />
      <p>Τη φωνή και την ταχύτητα τις διαλέγεις στη <Link to="/settings/voice">Φωνή</Link>.</p>
      {status}
    </Screen>
  );
}

/** The speed, with «Δοκίμασε». Also in the first-use set-up. Saved on this device. */
export function RateChoice({ legend = "Ταχύτητα", onSaved }: { legend?: string; onSaved?: () => void }) {
  const speech = useSpeech();
  return (
    <>
      <OptionGroup legend={legend} name="rate" value={speech.rate} options={RATES}
        onChange={(v) => {
          speech.setRate(v);
          onSaved?.();
        }} />
      <div className="actions">
        <button type="button" className="btn" onClick={() => speech.speak(TRY_PHRASE)}>
          <Volume2 aria-hidden="true" />
          Δοκίμασε την ταχύτητα
        </button>
      </div>
    </>
  );
}

/** The voice of the app's own «Άκου» (Web Speech API). Not the voice of VoiceOver or TalkBack. */
export function SettingsVoice() {
  const speech = useSpeech();
  const [saved, setSaved] = useState(false);
  const done = () => {
    setSaved(true);
    announce("Αποθηκεύτηκε.");
  };
  return (
    <Screen title="Φωνή" back="/settings">
      <p>Η φωνή που διαβάζει όταν πατάς «Άκου». Η φωνή του VoiceOver ή του TalkBack αλλάζει από τις ρυθμίσεις του κινητού.</p>
      <NoVoice />
      {speech.hasGreek && (
        <>
          <fieldset className="field">
            <legend>Φωνή</legend>
            <div className="radio-cards">
              {speech.voices.map((v) => {
                const on = v.voiceURI === speech.voice?.voiceURI;
                return (
                  <div key={v.voiceURI} className="voice-row">
                    <label className={`radio-card ${on ? "is-on" : ""}`}>
                      <input type="radio" name="voice" checked={on} onChange={() => { speech.setVoice(v.voiceURI); done(); }} />
                      <span>{voiceLabel(v)}</span>
                      {on && <Check aria-hidden="true" className="tick" />}
                    </label>
                    <button type="button" className="btn" onClick={() => speech.speak(TRY_PHRASE, { voice: v })}>
                      <Volume2 aria-hidden="true" />
                      Δοκίμασε<span className="sr-only"> τη φωνή {voiceLabel(v)}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </fieldset>
          <RateChoice onSaved={done} />
        </>
      )}
      <p className="saved">
        {saved && (
          <>
            <Check aria-hidden="true" /> Αποθηκεύτηκε.
          </>
        )}
      </p>
    </Screen>
  );
}
