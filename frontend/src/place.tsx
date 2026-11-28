// Where am I (WCAG 2.4.8): screens inside a section (questions, practice, reports) say which
// section in the page title and under the heading. Screen reads it from here.

import { createContext, useContext, type ReactNode } from "react";
import { useParams } from "react-router-dom";
import { sectionLabel } from "./screens/Chapter";
import type { Study } from "./types";
import { useLoad } from "./useLoad";

const PlaceContext = createContext<string | null>(null);

export function SectionPlace({ children }: { children: ReactNode }) {
  const { id } = useParams();
  const { data } = useLoad<Study>(id ? `/sections/${id}/study` : null);
  return <PlaceContext.Provider value={data ? sectionLabel(data) : null}>{children}</PlaceContext.Provider>;
}

export const usePlace = () => useContext(PlaceContext);
