import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Check, ChevronRight, Info, Plus, Settings as SettingsIcon, Trash2 } from "lucide-react";
import { useClock } from "../demo";
import { api, errorText } from "../api";
import { Screen } from "../components/Screen";
import { MascotDisc } from "../components/Mascot";
import { COURSE_ICONS, CourseIcon, Loading, Notice } from "../components/common";
import { OptionGroup, onOff } from "../components/OptionGroup";
import { useSettings } from "../settings";
import { useSpeech } from "../speech";
import type { Course } from "../types";
import { useLoad } from "../useLoad";

/** One quiet tip on first use instead of a questionnaire. Closes with one tap.
 *  The one thing it asks: should the app read each new screen by itself? Off until the
 *  student says yes, so its voice never talks over a screen reader. */
function FirstTip() {
  const { settings, loaded, update } = useSettings();
  const speech = useSpeech();
  if (!loaded || settings.onboarded) return null;
  return (
    <Notice icon={SettingsIcon}>
      <p>
        Μπορείς να αλλάξεις γράμματα, χρώματα και ήχο όποτε θέλεις, στις <Link to="/settings">Ρυθμίσεις</Link>.
      </p>
      <p>
        <Link className="text-link" to="/setup-together">Θέλω να τη ρυθμίσω μαζί με κάποιον που εμπιστεύομαι</Link>
      </p>
      {speech.enabled && (
        <OptionGroup legend="Να διαβάζει μόνο του κάθε νέα οθόνη;" name="first-auto-read" value={settings.autoRead}
          onChange={(v) => update({ autoRead: v })} options={onOff} />
      )}
      <button type="button" className="btn" onClick={() => update({ onboarded: true })}>
        <Check aria-hidden="true" />
        Εντάξει
      </button>
    </Notice>
  );
}

export function Courses() {
  const clock = useClock();
  const { data: courses, error } = useLoad<Course[]>(`/courses?${clock.query}`);
  const { settings } = useSettings();
  const navigate = useNavigate();

  const listen = [{ text: "Τα μαθήματά μου." }, ...(courses ?? []).map((c) => ({ text: `${c.name}.` }))];

  return (
    <Screen title="Τα μαθήματά μου" back="/" listen={listen} autoRead={settings.autoRead && !!courses}>
      <FirstTip />
      {courses?.some((c) => c.from_eclass) && (
        <Notice icon={Info}><p><strong>Προσομοιωμένα δεδομένα eClass.</strong> Τα μαθήματα έρχονται από το eClass του ΕΚΠΑ.</p></Notice>
      )}
      {error && <Notice tone="error" live>{error}</Notice>}
      {!courses && !error && <Loading />}
      {courses?.length === 0 && (
        <div className="empty-state">
          <MascotDisc pose="idle" className="mascot-big" />
          <p className="lead">Δεν έχεις ακόμα μαθήματα. Θες να προσθέσεις το πρώτο σου;</p>
        </div>
      )}
      {courses && courses.length > 0 && (
        <ul className="cards">
          {courses.map((c) => (
            <li key={c.id}>
              <Link className="card card-link" to={`/courses/${c.id}`}>
                <CourseIcon name={c.icon} />
                <span className="card-body">
                  <span className="card-title">{c.name}</span>
                  {c.teaching && <span><strong>Στο μάθημα:</strong> {c.teaching}</span>}
                  {c.with_material > 0
                    ? <span><strong>Έχεις μελετήσει:</strong> {c.studied} από {c.with_material} ενότητες</span>
                    : <span>{c.chapters === 1 ? "1 κεφάλαιο" : `${c.chapters} κεφάλαια`}</span>}
                  {c.next_text && <span className="next-step">{c.next_text}</span>}
                  {c.proposals > 0 && <span className="badge">Έχεις πρόταση</span>}
                </span>
                <ChevronRight aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="actions">
        <button type="button" className="btn btn-primary" onClick={() => navigate("/courses/new")}>
          <Plus aria-hidden="true" />
          Νέο μάθημα
        </button>
        {courses && courses.length > 0 && (
          <Link className="btn" to="/courses/remove">
            <Trash2 aria-hidden="true" />
            Αφαίρεση μαθήματος
          </Link>
        )}
      </div>
    </Screen>
  );
}

interface EkpaCourse {
  ekpa_id: string;
  name: string;
  icon: string;
  added: boolean;
  course_id: number | null;
}

/** New courses come from the student's eClass: they tick the ones they want and pick a symbol for each. */
export function NewCourse() {
  const navigate = useNavigate();
  const clock = useClock();
  const { data: offered, error: loadError } = useLoad<EkpaCourse[]>(`/ekpa/courses?${clock.query}`);
  const [picked, setPicked] = useState<Record<string, string>>({}); // ekpa_id -> symbol
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const toggle = (c: EkpaCourse) =>
    setPicked((p) => {
      const next = { ...p };
      if (c.ekpa_id in next) delete next[c.ekpa_id];
      else next[c.ekpa_id] = c.icon in COURSE_ICONS ? c.icon : "book";
      return next;
    });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const courses = Object.entries(picked).map(([ekpa_id, icon]) => ({ ekpa_id, icon }));
    if (!courses.length) {
      setError("Διάλεξε τουλάχιστον ένα μάθημα.");
      return;
    }
    setSaving(true);
    try {
      await api.post(`/ekpa/courses?${clock.query}`, { courses });
      navigate("/courses", { replace: true });
    } catch (err) {
      setError(errorText(err));
      setSaving(false);
    }
  };

  return (
    <Screen title="Νέο μάθημα" back="/courses">
      <p>Αυτά είναι τα μαθήματά σου στο eClass. Διάλεξε ποια θέλεις να έχεις εδώ.</p>
      {loadError && <Notice tone="error" live>{loadError}</Notice>}
      {!offered && !loadError && <Loading />}
      {offered && (
        <form onSubmit={submit} noValidate>
          <fieldset className="field">
            <legend>Τα μαθήματά σου στο eClass</legend>
            <ul className="plain-list eclass-courses">
              {offered.map((c) => (
                <li key={c.ekpa_id} className="eclass-course">
                  {c.added ? (
                    <p className="with-icon">
                      <CourseIcon name={c.icon} />
                      <span><strong>{c.name}</strong> <span className="muted">Είναι ήδη στην εφαρμογή</span></span>
                    </p>
                  ) : (
                    <>
                      <label className="check-card">
                        <input type="checkbox" checked={c.ekpa_id in picked} onChange={() => toggle(c)}
                          aria-describedby={error ? "pick-error" : undefined} />
                        <span>{c.name}</span>
                      </label>
                      {c.ekpa_id in picked && (
                        <fieldset className="field icon-choice">
                          <legend>Σύμβολο για «{c.name}»</legend>
                          <div className="icon-grid">
                            {Object.entries(COURSE_ICONS).map(([key, { icon: Icon, label }]) => (
                              <label key={key} className="icon-option">
                                <input type="radio" name={`icon-${c.ekpa_id}`} value={key} checked={picked[c.ekpa_id] === key}
                                  onChange={() => setPicked((p) => ({ ...p, [c.ekpa_id]: key }))} />
                                <Icon aria-hidden="true" />
                                <span>{label}</span>
                              </label>
                            ))}
                          </div>
                        </fieldset>
                      )}
                    </>
                  )}
                </li>
              ))}
            </ul>
          </fieldset>
          {error && <p id="pick-error" className="field-error" role="alert">{error}</p>}
          <div className="actions">
            <button type="submit" className="btn btn-primary" aria-disabled={saving}>
              <Plus aria-hidden="true" />
              {saving ? "Προστίθενται..." : "Πρόσθεσε τα μαθήματα"}
            </button>
          </div>
        </form>
      )}
    </Screen>
  );
}

/** «Αφαίρεση μαθήματος»: choose which course; the next screen asks once more. */
export function RemoveCourse() {
  const { data: courses, error } = useLoad<Course[]>("/courses");
  return (
    <Screen title="Αφαίρεση μαθήματος" back="/courses">
      <p>Ποιο μάθημα θέλεις να αφαιρέσεις; Θα σε ρωτήσουμε ξανά πριν σβηστεί.</p>
      {error && <Notice tone="error" live>{error}</Notice>}
      {!courses && !error && <Loading />}
      {courses?.length === 0 && <p>Δεν έχεις μαθήματα.</p>}
      <ul className="cards">
        {courses?.map((c) => (
          <li key={c.id}>
            <Link className="card card-link" to={`/courses/${c.id}/delete`}>
              <CourseIcon name={c.icon} />
              <span className="card-body">
                <span className="card-title">{c.name}</span>
              </span>
              <Trash2 aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </Screen>
  );
}
