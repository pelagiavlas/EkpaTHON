import { useState, type FormEvent } from "react";
import { Check, Copy, Eye, EyeOff, UserRound, X } from "lucide-react";
import { api, errorText } from "../api";
import { Screen } from "../components/Screen";
import { Notice } from "../components/common";
import type { Supporter, SupporterScope } from "../types";
import { useLoad } from "../useLoad";

const SEES: Record<SupporterScope, string> = {
  course: "μόνο πόση βοήθεια χρειάζεσαι σε κάθε μάθημα.",
  section: "πόση βοήθεια χρειάζεσαι σε κάθε μάθημα και τον τρόπο μελέτης σε κάθε ενότητα.",
};

export function SupporterScreen() {
  const { data: supporters, reload } = useLoad<Supporter[]>("/supporters");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [scope, setScope] = useState<SupporterScope>("course");

  const link = (s: Supporter) => `${window.location.origin}/shared/${s.token}`;

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Γράψε το όνομα του ανθρώπου.");
      return;
    }
    try {
      await api.post("/supporters", { name: name.trim(), scope });
      setName("");
      setScope("course");
      setError(null);
      setMessage("Έτοιμο. Στείλε τον σύνδεσμο μόνο σε αυτόν τον άνθρωπο.");
      reload();
    } catch (err) {
      setError(errorText(err));
    }
  };

  /** One tap, no "are you sure": stopping must always be easy. A new link can be given at any time. */
  const revoke = async (s: Supporter) => {
    await api.del(`/supporters/${s.id}`).catch(() => undefined);
    setMessage(`Η πρόσβαση για «${s.name}» σταμάτησε. Ο σύνδεσμος δεν δουλεύει πια.`);
    reload();
  };

  const changeScope = async (s: Supporter, to: SupporterScope) => {
    try {
      await api.put(`/supporters/${s.id}/scope`, { scope: to });
      setMessage(`Έγινε. Τώρα το άτομο «${s.name}» βλέπει ${SEES[to]}`);
      reload();
    } catch (err) {
      setMessage(errorText(err));
    }
  };

  const copy = async (s: Supporter) => {
    try {
      await navigator.clipboard.writeText(link(s));
      setMessage("Ο σύνδεσμος αντιγράφηκε.");
    } catch {
      setMessage("Δεν έγινε αντιγραφή. Επίλεξε τον σύνδεσμο και αντίγραψέ τον.");
    }
  };

  return (
    <Screen title="Υποστηρικτής" back="/settings">
      <p>Μπορείς να δείξεις την πρόοδό σου σε έναν άνθρωπο που εμπιστεύεσαι. Για παράδειγμα, σε κάποιον από τη Μονάδα Προσβασιμότητας ή από την οικογένειά σου.</p>
      <ul className="plain-list">
        <li>Εσύ διαλέγεις τι θα βλέπει.</li>
        <li>Δεν θα βλέπει ποτέ τις απαντήσεις σου.</li>
        <li>Κάθε 4 εβδομάδες θα σε ρωτάμε αν θέλεις να βλέπει λιγότερα.</li>
        <li>Μπορείς να σταματήσεις την πρόσβαση όποτε θέλεις, με ένα πάτημα.</li>
      </ul>
      {message && <Notice tone="success" icon={Check} live>{message}</Notice>}

      {supporters && supporters.length > 0 && (
        <section aria-labelledby="active-title">
          <h2 id="active-title">Ποιοι βλέπουν την πρόοδό σου</h2>
          <ul className="cards">
            {supporters.map((s) => (
              <li key={s.id} className="card">
                <UserRound aria-hidden="true" className="course-icon" />
                <div className="card-body">
                  <span className="card-title">{s.name}</span>
                  <span>Βλέπει {SEES[s.scope]}</span>
                  <span className="link-text">{link(s)}</span>
                  <div className="actions actions-row">
                    <button type="button" className="btn" onClick={() => copy(s)}>
                      <Copy aria-hidden="true" />
                      Αντίγραψε τον σύνδεσμο
                    </button>
                    {s.scope === "section" ? (
                      <button type="button" className="btn" onClick={() => changeScope(s, "course")}>
                        <EyeOff aria-hidden="true" />
                        Να βλέπει λιγότερα
                      </button>
                    ) : (
                      <button type="button" className="btn" onClick={() => changeScope(s, "section")}>
                        <Eye aria-hidden="true" />
                        Να βλέπει και κάθε ενότητα
                      </button>
                    )}
                    <button type="button" className="btn btn-danger" onClick={() => revoke(s)}>
                      <X aria-hidden="true" />
                      Σταμάτα την πρόσβαση για «{s.name}»
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <form onSubmit={add} noValidate>
        <div className="field">
          <label htmlFor="supporter-name">Σε ποιον θέλεις να δώσεις πρόσβαση;</label>
          <input id="supporter-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off"
            aria-invalid={!!error} aria-describedby={error ? "supporter-error" : undefined} />
          {error && <p id="supporter-error" className="field-error" role="alert">{error}</p>}
        </div>
        <fieldset className="field">
          <legend>Τι θα βλέπει;</legend>
          <div className="radio-cards">
            {(["course", "section"] as const).map((v) => (
              <label key={v} className={`radio-card ${scope === v ? "is-on" : ""}`}>
                <input type="radio" name="scope" checked={scope === v} onChange={() => setScope(v)} />
                <span>{v === "course" ? "Λιγότερα" : "Περισσότερα"}: {SEES[v]}</span>
                {scope === v && <Check aria-hidden="true" className="tick" />}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="actions">
          <button type="submit" className="btn btn-primary">
            <UserRound aria-hidden="true" />
            Δώσε πρόσβαση
          </button>
        </div>
      </form>
    </Screen>
  );
}
