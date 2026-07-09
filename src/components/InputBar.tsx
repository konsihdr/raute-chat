import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent } from "react";

interface Props {
  nick: string;
  roomLabel: string | null;
  onSend: (text: string) => void;
  onTyping: (typing: boolean) => void;
  onFiles: (files: File[]) => void;
}

export function InputBar({ nick, roomLabel, onSend, onTyping, onFiles }: Props) {
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Beim Raumwechsel den Fokus zurück in die Eingabezeile holen
  useEffect(() => {
    inputRef.current?.focus();
  }, [roomLabel]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!value.trim()) return;
    const text = value;
    setValue("");
    onTyping(false);
    onSend(text);
  };

  // Bilder direkt aus der Zwischenablage hochladen
  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const files = Array.from(e.clipboardData.files);
    if (files.length > 0) {
      e.preventDefault();
      onFiles(files);
    }
  };

  return (
    <form className="inputbar" onSubmit={submit}>
      <span className="prompt">
        [{roomLabel ?? "-"}] {`<${nick}>`}
      </span>
      <input
        ref={inputRef}
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          // Kommandos lösen keine Tipp-Anzeige aus
          onTyping(e.target.value.length > 0 && !e.target.value.startsWith("/"));
        }}
        onPaste={onPaste}
        placeholder={roomLabel ? "message — /help for commands" : "/join #room:server"}
        autoFocus
        spellCheck={false}
        autoComplete="off"
      />
      <button
        type="button"
        className="linkbtn attach"
        title="upload file (or paste/drop an image)"
        onClick={() => fileRef.current?.click()}
      >
        [+file]
      </button>
      <input
        type="file"
        multiple
        hidden
        ref={fileRef}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          if (files.length > 0) onFiles(files);
          e.target.value = "";
        }}
      />
    </form>
  );
}
