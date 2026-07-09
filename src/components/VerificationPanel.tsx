import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  VerificationPhase,
  VerificationRequestEvent,
  VerifierEvent,
  type ShowSasCallbacks,
  type VerificationRequest,
} from "matrix-js-sdk/lib/crypto-api/index.js";
import { errorMessage } from "../matrix";

interface Props {
  request: VerificationRequest;
  /** Wird genau einmal gerufen, wenn die Verifikation erfolgreich war */
  onDone: () => void;
  onClose: () => void;
}

/**
 * Geräte-Verifikation als IRC-artige Banner-Zeile: Anfrage annehmen,
 * SAS-Emojis vergleichen, fertig. Funktioniert in beide Richtungen
 * (eingehend von anderem Gerät oder ausgehend via /verify).
 */
export function VerificationPanel({ request, onDone, onClose }: Props) {
  const [, setTick] = useState(0);
  const [sas, setSas] = useState<ShowSasCallbacks | null>(null);
  const [error, setError] = useState<string | null>(null);
  const attachedRef = useRef(false);
  const doneRef = useRef(false);
  const startedRef = useRef(false);

  useEffect(() => {
    const onChange = () => {
      setTick((t) => t + 1);
      if (request.phase === VerificationPhase.Done && !doneRef.current) {
        doneRef.current = true;
        onDone();
      }
      // Nach dem Annehmen (Ready) direkt SAS starten — wir können eh nur
      // Emojis, ein extra Klick verwirrt nur. Der Initiator wartet, damit
      // nicht beide Seiten gleichzeitig starten.
      if (
        request.phase === VerificationPhase.Ready &&
        !request.initiatedByMe &&
        !request.verifier &&
        !startedRef.current
      ) {
        startedRef.current = true;
        request.startVerification("m.sas.v1").catch((e) => setError(errorMessage(e)));
      }
      // Sobald eine Seite SAS gestartet hat, existiert der Verifier —
      // Emojis anzeigen und auf das Ergebnis warten.
      const verifier = request.verifier;
      if (verifier && !attachedRef.current) {
        attachedRef.current = true;
        verifier.on(VerifierEvent.ShowSas, setSas);
        const existing = verifier.getShowSasCallbacks();
        if (existing) setSas(existing);
        verifier.verify().catch((e) => setError(errorMessage(e)));
      }
    };
    request.on(VerificationRequestEvent.Change, onChange);
    onChange();
    return () => {
      request.off(VerificationRequestEvent.Change, onChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  const phase = request.phase;
  let body: ReactNode;

  if (phase === VerificationPhase.Done) {
    body = (
      <>
        <span>✔ this session is now verified</span>
        <button className="linkbtn" onClick={onClose}>[close]</button>
      </>
    );
  } else if (phase === VerificationPhase.Cancelled) {
    body = (
      <>
        <span>
          cancelled{request.cancellationCode ? ` (${request.cancellationCode})` : ""}
          {error ? ` — ${error}` : ""}
        </span>
        <button className="linkbtn" onClick={onClose}>[close]</button>
      </>
    );
  } else if (sas) {
    body = (
      <>
        <span>compare with your other device:</span>
        <span className="sas">
          {(sas.sas.emoji ?? []).map(([emoji, name], i) => (
            <span key={i} className="sasemoji" title={name}>
              {emoji}
            </span>
          ))}
        </span>
        <button
          className="linkbtn"
          onClick={() => {
            void sas.confirm().catch((e) => setError(errorMessage(e)));
            setSas(null);
          }}
        >
          [they match]
        </button>
        <button
          className="linkbtn"
          onClick={() => {
            sas.mismatch();
            setSas(null);
          }}
        >
          [no match]
        </button>
      </>
    );
  } else if (phase === VerificationPhase.Requested && !request.initiatedByMe) {
    body = (
      <>
        <span>
          verification request from {request.otherUserId}
          {request.otherDeviceId ? ` (${request.otherDeviceId})` : ""}
        </span>
        <button className="linkbtn" onClick={() => void request.accept().catch((e) => setError(errorMessage(e)))}>
          [accept]
        </button>
        <button className="linkbtn" onClick={() => void request.cancel().catch(() => {})}>
          [decline]
        </button>
      </>
    );
  } else if (phase === VerificationPhase.Ready && request.initiatedByMe) {
    body = (
      <>
        <span>accepted —</span>
        <button
          className="linkbtn"
          onClick={() => void request.startVerification("m.sas.v1").catch((e) => setError(errorMessage(e)))}
        >
          [start emoji verification]
        </button>
        <button className="linkbtn" onClick={() => void request.cancel().catch(() => {})}>
          [cancel]
        </button>
      </>
    );
  } else {
    body = (
      <>
        <span>waiting for your other device …</span>
        <button className="linkbtn" onClick={() => void request.cancel().catch(() => {})}>
          [cancel]
        </button>
      </>
    );
  }

  return (
    <div className="verifybar">
      -!- verification: {body}
      {error && <span> — error: {error}</span>}
    </div>
  );
}
