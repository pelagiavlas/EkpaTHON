// Feature switches from backend/config.toml ([features]) and REVIEW_MODE.
// Anything that is not safe to run yet stays off, and its UI is not rendered.
// Asked once per tab and kept in memory, so the always-visible buttons add no requests.

import { useEffect, useState } from "react";
import { api } from "./api";
import { useDemoMode } from "./demo";

export interface Features {
  help_now: boolean;
  alerts: boolean;
  forum: boolean;
  review: boolean;
  demo: boolean;
  community: boolean; // the forum, as a demo only (?demo=1 or DEMO_MODE)
}

const OFF: Features = { help_now: false, alerts: false, forum: false, review: false, demo: false, community: false };
const cache: Record<string, Features> = {};

export function useFeatures(): Features {
  const demo = useDemoMode();
  const key = demo ? "?demo=true" : "";
  const [features, setFeatures] = useState<Features | null>(cache[key] ?? null);

  useEffect(() => {
    if (cache[key]) {
      setFeatures(cache[key]);
      return;
    }
    api.get<Features>(`/features${key}`).then((f) => {
      cache[key] = f;
      setFeatures(f);
    }).catch(() => undefined);
  }, [key]);

  return features ?? OFF;
}

export function demoQuery(demo: boolean) {
  return demo ? "?demo=true" : "";
}
