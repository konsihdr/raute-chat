import { useEffect, useRef, useState, type FormEvent } from "react";

interface Props {
  nick: string;
  roomLabel: string | null;
  onSend: (text: string) => void;
}

export function InputBar({ nick, roomLabel, onSend }: Props) {
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  // Beim Raumwechsel den Fokus zurück in die Eingabezeile holen
  useEffect(() => {
    inputRef.current?.focus();
  }, [roomLabel]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!value.trim()) return;
    const text = value;
    setValue("");
    onSend(text);
  };

  return (
    <form className="inputbar" onSubmit={submit}>
      <span className="prompt">
        [{roomLabel ?? "-"}] {`<${nick}>`}
      </span>
      <input
        ref={inputRef}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={roomLabel ? "message — /help for commands" : "/join #room:server"}
        autoFocus
        spellCheck={false}
        autoComplete="off"
      />
    </form>
  );
}
