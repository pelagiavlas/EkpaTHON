import { BookA, Info, Trash2, Volume2 } from "lucide-react";
import { api } from "../api";
import { Screen } from "../components/Screen";
import { Loading, Notice } from "../components/common";
import type { WordResult } from "../components/Words";
import { useSpeech } from "../speech";
import { useLoad } from "../useLoad";

/** «Οι λέξεις μου»: every word the student asked about, with its simple explanation. */
export function WordsScreen() {
  const { data, error, reload } = useLoad<WordResult[]>("/words");
  const speech = useSpeech();

  return (
    <Screen title="Οι λέξεις μου" back="/progress"
      listen={data ? [{ text: "Οι λέξεις μου." }, ...data.map((w) => ({ text: w.found ? `${w.term}: ${w.gloss}.` : `${w.word}.` }))] : undefined}>
      {error && <Notice tone="error" live>{error}</Notice>}
      {!data && !error && <Loading />}
      {data?.length === 0 && (
        <p>Εδώ θα βλέπεις τις λέξεις που ζήτησες. Πάτησε «Δεν ξέρω μια λέξη» όταν διαβάζεις μια ενότητα.</p>
      )}
      {data && data.length > 0 && (
        <ul className="cards">
          {data.map((w) => (
            <li key={w.id} className="card word-card">
              {w.found ? <BookA aria-hidden="true" className="course-icon" /> : <Info aria-hidden="true" className="course-icon" />}
              <span className="card-body">
                <span className="card-title">{w.found ? w.term : w.word}</span>
                <span>{w.found ? w.gloss : "Δεν έχουμε ακόμα εξήγηση. Τη σημειώσαμε, για να τη δει κάποιος."}</span>
                <span className="actions actions-row">
                  {w.found && speech.supported && (
                    <button type="button" className="btn" onClick={() => speech.speak(`${w.term}: ${w.gloss}`)}
                      aria-label={`Άκου: ${w.term}`}>
                      <Volume2 aria-hidden="true" />
                      Άκου
                    </button>
                  )}
                  <button type="button" className="btn" onClick={async () => { await api.del(`/words/${w.id}`); reload(); }}
                    aria-label={`Αφαίρεση: ${w.found ? w.term : w.word}`}>
                    <Trash2 aria-hidden="true" />
                    Αφαίρεση
                  </button>
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Screen>
  );
}
