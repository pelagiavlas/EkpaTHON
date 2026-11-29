import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { registerSW } from "virtual:pwa-register";
import { App } from "./App";
import { SettingsProvider } from "./settings";
import { SpeechProvider } from "./speech";
// Fonts inside the PWA, so they also work offline: Greek and Latin (numbers, "PDF", "eClass").
import "@fontsource/commissioner/greek-600.css";
import "@fontsource/commissioner/greek-700.css";
import "@fontsource/commissioner/greek-800.css";
import "@fontsource/commissioner/latin-600.css";
import "@fontsource/commissioner/latin-700.css";
import "@fontsource/commissioner/latin-800.css";
import "@fontsource/noto-sans/greek-400.css";
import "@fontsource/noto-sans/greek-600.css";
import "@fontsource/noto-sans/greek-700.css";
import "@fontsource/noto-sans/latin-400.css";
import "@fontsource/noto-sans/latin-600.css";
import "@fontsource/noto-sans/latin-700.css";
import "./styles.css";

registerSW({ immediate: true });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <SettingsProvider>
        <SpeechProvider>
          <App />
        </SpeechProvider>
      </SettingsProvider>
    </BrowserRouter>
  </StrictMode>,
);
