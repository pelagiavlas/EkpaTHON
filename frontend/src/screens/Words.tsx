import { Link } from "react-router-dom";
import { BookA, Info, Trash2, Volume2 } from "lucide-react";
import { api } from "../api";
import { announce } from "../announce";
import { Screen } from "../components/Screen";
import { Loading, Notice } from "../components/common";
import { useSpeech } from "../speech";
import type { MyWord } from "../types";
import { useLoad } from "../useLoad";

/** «Οι λέξεις μου»: every word the student asked about, from every section, with its explanation. */
export function WordsScreen() {
  const { data, error, reload } = useLoad<MyWord[]>("/unknown-words");
  const speech = useSpeech();

  const remove = async (w: MyWord) => {
    await api.del(`/unknown-words/${w.id}`);
    announce(`Η λέξη «${w.word}» βγήκε από τη λίστα.`);
    reload();
  };

  return (
    <Screen title="Οι λέξεις μου" back="/progress"
      listen={data ? [{ text: "Οι λέξεις μου." }, ...data.map((w) => ({ text: w.gloss ? `${w.word}: ${w.gloss}.` : `${w.word}.` }))] : undefined}>
      {error && <Notice tone="error" live>{error}</Notice>}
      {!data && !error && <Loading />}
      {data?.length === 0 && (
        <p>Εδώ θα βλέπεις τις λέξεις που ρώτησες. Πάτησε «Δεν ξέρω μια λέξη» όταν διαβάζεις μια ενότητα.</p>
      )}
      {data && data.length > 0 && (
        <ul className="cards">
          {data.map((w) => (
            <li key={w.id} className="card">
              {w.gloss ? <BookA aria-hidden="true" className="course-icon" /> : <Info aria-hidden="true" className="course-icon" />}
              <div className="card-body">
                <span className="card-title">{w.word}</span>
                <span>{w.gloss ?? "Δεν έχουμε ακόμα εξήγηση. Τη σημειώσαμε, για να τη δει κάποιος."}</span>
                <span>
                  Από την ενότητα <Link to={`/sections/${w.section_id}`}>{w.section_label}</Link>
                </span>
                <div className="actions actions-row">
                  {w.gloss && speech.enabled && (
                    <button type="button" className="btn" onClick={() => speech.speak(`${w.word}: ${w.gloss}`)}>
                      <Volume2 aria-hidden="true" />
                      Άκου<span className="sr-only"> τη λέξη {w.word}</span>
                    </button>
                  )}
                  <button type="button" className="btn" onClick={() => remove(w)}>
                    <Trash2 aria-hidden="true" />
                    Βγάλ' την από τη λίστα<span className="sr-only">: {w.word}</span>
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Screen>
  );
}
