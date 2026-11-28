import React from "react";
import ReactDOM from "react-dom/client";
// Bundled fonts (SIL Open Font License) – no network access needed.
import "@fontsource/inter/400.css";
import "@fontsource/inter/400-italic.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/400-italic.css";
import "@fontsource/jetbrains-mono/700.css";
import "./styles/app.css";
import "./styles/preview.css";
import { applySettingsToDom, DEFAULT_SETTINGS } from "./settings/settings";
import App from "./App";
import { startApp } from "./app/startup";

applySettingsToDom(DEFAULT_SETTINGS);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

void startApp().catch((e) => {
  console.error("startup failed", e);
});
