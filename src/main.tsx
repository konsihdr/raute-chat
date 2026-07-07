import { createRoot } from "react-dom/client";
import App from "./App";
import "./irc.css";

// Bewusst ohne StrictMode: dessen doppelte Effekt-Ausführung würde
// den Matrix-Client (Login, Sync) doppelt starten.
createRoot(document.getElementById("root")!).render(<App />);
