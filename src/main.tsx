import { createRoot } from "react-dom/client";
import App from "./App";
import { initAnalytics } from "./analytics";
import "./irc.css";

initAnalytics();

// iOS-Tastatur: die WKWebView verkleinert nur den Visual Viewport, nicht
// das Layout — ohne Kopplung schiebt sich die Seite beim Fokussieren der
// Eingabezeile aus dem Bildschirm. Höhe daher an den Visual Viewport
// binden und Scroll-Versatz sofort zurücksetzen.
const vv = window.visualViewport;
if (vv) {
  const apply = () => {
    document.documentElement.style.setProperty("--vvh", `${Math.round(vv.height)}px`);
    // Tastatur offen? Dann braucht die Eingabezeile keinen Safe-Area-
    // Abstand mehr — der Home-Indicator liegt hinter der Tastatur.
    document.documentElement.classList.toggle("kb-open", vv.height < window.innerHeight * 0.8);
    window.scrollTo(0, 0);
  };
  vv.addEventListener("resize", apply);
  // Falls iOS die Seite doch verschiebt (z.B. Fokus-Scroll): sofort zurück
  vv.addEventListener("scroll", apply);
  window.addEventListener("scroll", () => window.scrollTo(0, 0));
  apply();
}

// PWA: Service Worker nur im Browser registrieren — in den Tauri-Apps
// (WKWebView, eigenes Caching überflüssig) und im Dev-Modus nicht.
if (
  "serviceWorker" in navigator &&
  !("__TAURI_INTERNALS__" in window) &&
  import.meta.env.PROD
) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  });
}

// Bewusst ohne StrictMode: dessen doppelte Effekt-Ausführung würde
// den Matrix-Client (Login, Sync) doppelt starten.
createRoot(document.getElementById("root")!).render(<App />);
