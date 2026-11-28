import type { ReactElement } from "react";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { SettingsProvider } from "../settings";
import { SpeechProvider } from "../speech";
import { Announcer } from "../announce";

/** Render a screen the way App does: router, settings, speech and the one live region. */
export function renderApp(ui: ReactElement, path = "/") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <SettingsProvider>
        <SpeechProvider>
          <Announcer />
          {ui}
        </SpeechProvider>
      </SettingsProvider>
    </MemoryRouter>,
  );
}

/** The always-present live region that announce() writes to. */
export const liveRegion = () => document.getElementById("announcer")!;
