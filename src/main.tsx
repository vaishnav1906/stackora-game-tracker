import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { installErrorReporting } from "./lib/errorReporting";
import { captureInstallPrompt } from "./lib/install";

installErrorReporting();
captureInstallPrompt();

// Installable app (home screen on iPhone, iPad and Android). Only in the real build: the dev server stays uncached.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  });
}

createRoot(document.getElementById("root")!).render(<App />);
