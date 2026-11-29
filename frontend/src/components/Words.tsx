import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { BookA, Check, Info, Languages, Volume2 } from "lucide-react";
import { api, errorText } from "../api";
import { Notice } from "./common";
import { useSpeech } from "../speech";

export interface WordResult {
  id: number;
  word: string;
  term: string | null;
  gloss: string | null;
  found: boolean;
  message: string | null;
}

function plain(text: string) {
  return text.replace(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g, "$1");
}

/** «Δεν ξέρω αυτή τη λέξη». Two ways in:
 *  - select a word with mouse or finger, then press the button;
 *  - or press the button first: every word of this part becomes a button (keyboard and screen reader friendly). */
export function WordHelp({ sectionId, paragraphs, picking, setPicking }: {
  sectionId: number;
  paragraphs: string[];
  picking: boolean;
  setPicking: (v: boolean) => void;
}) {
  const speech = useSpeech();
  const [result, setResult] = useState<WordResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  const lookUp = async (word: string) => {
    try {
      const r = await api.post<WordResult>(`/sections/${sectionId}/words`, { word });
      setResult(r);
      setError(null);
      setPicking(false);
      setTimeout(() => resultRef.current?.focus(), 0);
    } catch (err) {
      setError(errorText(err));
    }
  };

  const start = () => {
    const selected = window.getSelection()?.toString().trim() ?? "";
    if (selected && selected.split(/\s+/).length <= 3) {
      window.getSelection()?.removeAllRanges();
      lookUp(selected);
    } else {
      setResult(null);
      setPicking(true);
    }
  };

  const explanation = result && (result.found ? `${result.term ?? result.word}: ${result.gloss}` : result.message ?? "");

  return (
    <div className="word-help">
      {!picking && (
        <div className="actions actions-row">
          <button type="button" className="btn" onClick={start}>
            <Languages aria-hidden="true" />
            Δεν ξέρω μια λέξη
          </button>
          <Link className="text-link" to="/words">
            <BookA aria-hidden="true" />
            Οι λέξεις μου
          </Link>
        </div>
      )}

      {picking && (
        <section className="panel word-picker" aria-labelledby={`pick-${sectionId}`}>
          <h2 id={`pick-${sectionId}`}>Πάτησε τη λέξη που δεν ξέρεις</h2>
          {paragraphs.map((p, i) => (
            <p key={i} role="group" aria-label={`Παράγραφος ${i + 1}`}>
              {plain(p).split(/\s+/).filter(Boolean).map((w, j) => (
                <button key={j} type="button" className="word-btn" onClick={() => lookUp(w)}>
                  {w}
                </button>
              ))}
            </p>
          ))}
          <button type="button" className="btn" onClick={() => setPicking(false)}>
            <Check aria-hidden="true" />
            Τέλος
          </button>
        </section>
      )}

      {error && <Notice tone="error" live>{error}</Notice>}
      {result && (
        <div ref={resultRef} tabIndex={-1} className="feedback">
          <Notice tone={result.found ? "success" : "info"} icon={result.found ? BookA : Info}>
            <p className="feedback-message">«{result.word}»</p>
            {result.found ? <p><strong>{result.term}</strong>: {result.gloss}</p> : <p>{result.message}</p>}
            {result.found && speech.supported && (
              <button type="button" className="btn" onClick={() => speech.speak(explanation ?? "")}>
                <Volume2 aria-hidden="true" />
                Άκου
              </button>
            )}
          </Notice>
        </div>
      )}
    </div>
  );
}
