import { useEffect } from "react";
import { CircleCheck, Flag, Info, MapPin } from "lucide-react";
import { api } from "../api";
import { Notice } from "./common";
import type { Milestone, Support } from "../types";

/** The level changes by itself (never in the middle of a visit). On the day it changes, the section
 *  starts with a calm note: what changed and why. Never a grade; help stays where it always is. */
export function LevelChangeNote({ support }: { support: Support }) {
  const change = support.change;
  if (!change) return null;
  return (
    <Notice icon={Info} live>
      <p>{change.message}</p>
      <p>Τα γράμματα, τα χρώματα και ο ήχος μένουν όπως τα έχεις.</p>
    </Notice>
  );
}

/** Calm "first time" messages. No animation, no sound effect, shown once. */
export function MilestoneNotes({ items }: { items: Milestone[] }) {
  useEffect(() => {
    items.forEach((m) => api.post(`/milestones/${m.key}/seen`).catch(() => undefined));
  }, [items]);
  if (!items.length) return null;
  return (
    <>
      {items.map((m) => (
        <Notice key={m.key} tone="success" icon={Flag} live>
          <p>{m.text}</p>
        </Notice>
      ))}
    </>
  );
}

export interface SentencePick {
  paragraph: number;
  sentences: string[];
  tried: number[];
  found: number | null;
  onPick: (index: number) => void;
}

/** The ORIGINAL text, paragraphs numbered (hints say "2η παράγραφο").
 *  `highlight`: the paragraph a hint points to, marked with a frame AND the word "Εδώ".
 *  `pick`: the sentences of that paragraph become buttons (keyboard and screen reader friendly). */
export function OriginalText({ paragraphs, highlight, pick, idPrefix = "orig" }: {
  paragraphs: string[];
  highlight?: number | null;
  pick?: SentencePick | null;
  idPrefix?: string;
}) {
  return (
    <ol className="original-paras">
      {paragraphs.map((p, i) => {
        const here = highlight === i;
        const picking = pick && pick.paragraph === i;
        return (
          <li key={i} id={`${idPrefix}-p${i}`} className={here ? "para-here" : undefined}>
            {here && (
              <p className="here-label">
                <MapPin aria-hidden="true" /> Εδώ
              </p>
            )}
            {picking ? (
              <div role="group" aria-label="Πάτησε την πρόταση που ψάχνεις" className="sentence-group">
                {pick.sentences.map((s, j) => {
                  const tried = pick.tried.includes(j);
                  const found = pick.found === j;
                  return (
                    <button
                      key={j}
                      type="button"
                      className={`sentence-btn ${tried ? "is-tried" : ""} ${found ? "is-found" : ""}`}
                      aria-disabled={tried || pick.found !== null}
                      onClick={() => !tried && pick.found === null && pick.onPick(j)}
                    >
                      {found && <CircleCheck aria-hidden="true" />}
                      <span>{s}</span>
                      {tried && <span className="sentence-note">Όχι αυτή</span>}
                      {found && <span className="sentence-note">Τη βρήκες</span>}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p>{p}</p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
