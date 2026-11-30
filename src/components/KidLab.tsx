"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "./Icon";
import { RichText } from "./RichText";

interface Message {
  role: "user" | "assistant";
  content: string;
}

interface ConversationSummary {
  id: number;
  title: string;
}

/** Minimaler Typ für die Spracherkennung von Safari und Chrome. */
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}
type RecognitionCtor = new () => Recognition;

/**
 * Der Kinderbereich: ein normaler KI-Chat. Links die eigenen Chats, rechts das Gespräch.
 * Ohne Nachrichten steht in der Mitte nur die Frage „Was bauen wir heute?“ mit Schreibfeld und Sprechen-Knopf.
 */
export function KidLab({ kidName }: { kidName: string }) {
  const router = useRouter();
  const [conversationId, setConversationId] = useState<number | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [history, setHistory] = useState<ConversationSummary[]>([]);
  const [navOpen, setNavOpen] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  function loadHistory() {
    fetch("/api/conversations")
      .then((r) => (r.ok ? r.json() : { conversations: [] }))
      .then((d) => setHistory(d.conversations ?? []))
      .catch(() => setHistory([]));
  }

  useEffect(loadHistory, []);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busy]);

  function newChat() {
    setConversationId(null);
    setMessages([]);
    setError("");
    setNavOpen(false);
  }

  async function open(c: ConversationSummary) {
    setNavOpen(false);
    const res = await fetch(`/api/conversations/${c.id}`);
    if (res.status === 401) return router.replace("/");
    if (!res.ok) return;
    const data = await res.json();
    setConversationId(c.id);
    setMessages(data.messages);
    setError("");
  }

  async function send(content: string) {
    const trimmed = content.trim();
    if (!trimmed || busy) return;
    const isNew = conversationId === null;
    setMessages((prev) => [...prev, { role: "user", content: trimmed }]);
    setText("");
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId, text: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401) {
        router.replace("/");
        return;
      }
      if (!res.ok) {
        setError(data.error ?? "Da ist etwas schiefgelaufen.");
        return;
      }
      setConversationId(data.conversationId);
      setMessages((prev) => [...prev, { role: "assistant", content: data.reply }]);
      if (isNew) loadHistory();
    } catch {
      setError("Keine Verbindung. Ist das WLAN an?");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await fetch("/api/logout", { method: "POST" });
    router.replace("/");
    router.refresh();
  }

  const empty = messages.length === 0;

  return (
    <main className={`lab ${navOpen ? "nav-open" : ""}`}>
      <aside className="side" aria-label="Deine Chats">
        <div className="side-head">
          <span className="brand">Yomakr</span>
          <button className="icon-btn only-narrow" onClick={() => setNavOpen(false)} aria-label="Schließen">
            <Icon name="close" size={22} />
          </button>
        </div>
        <button className="new-chat" onClick={newChat}>
          <Icon name="plus" size={20} /> Neuer Chat
        </button>
        {history.length > 0 && <span className="lbl">Deine Chats</span>}
        <nav className="chat-list">
          {history.map((c) => (
            <button key={c.id} className={c.id === conversationId ? "active" : ""} onClick={() => open(c)}>
              {c.title}
            </button>
          ))}
        </nav>
        <button className="quiet" onClick={logout}>
          Tschüss{kidName ? `, ${kidName}` : ""}
        </button>
      </aside>
      <div className="scrim only-narrow" onClick={() => setNavOpen(false)} aria-hidden />

      <section className="main">
        <header className="top only-narrow">
          <button className="icon-btn" onClick={() => setNavOpen(true)} aria-label="Deine Chats">
            <Icon name="menu" size={24} />
          </button>
          <span className="brand">Yomakr</span>
          <button className="icon-btn" onClick={newChat} aria-label="Neuer Chat">
            <Icon name="plus" size={24} />
          </button>
        </header>

        {empty ? (
          <div className="hero">
            <span className="lbl">{kidName ? `Hallo ${kidName}` : "Hallo"}</span>
            <h1>Was bauen wir heute?</h1>
            <Composer value={text} onChange={setText} onSend={send} busy={busy} center />
            {error && <p className="error">{error}</p>}
          </div>
        ) : (
          <>
            <div className="msgs">
              {messages.map((m, i) =>
                m.role === "user" ? (
                  <div key={i} className="msg user">
                    {m.content}
                  </div>
                ) : (
                  <div key={i} className="msg assistant">
                    <RichText text={m.content} />
                  </div>
                ),
              )}
              {busy && (
                <div className="thinking">
                  <i /> YoMa denkt nach
                </div>
              )}
              {error && <p className="error">{error}</p>}
              <div ref={bottom} />
            </div>
            <div className="composer-wrap">
              <Composer value={text} onChange={setText} onSend={send} busy={busy} />
            </div>
          </>
        )}
      </section>
    </main>
  );
}

/** Schreibfeld mit Pfeil plus Sprechen-Knopf (Spracherkennung des Browsers, sonst Diktat der Tastatur). */
function Composer({
  value,
  onChange,
  onSend,
  busy,
  center = false,
}: {
  value: string;
  onChange: (v: string) => void;
  onSend: (v: string) => void;
  busy: boolean;
  center?: boolean;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  const rec = useRef<Recognition | null>(null);
  const [listening, setListening] = useState(false);
  const [hint, setHint] = useState("");

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [value]);

  useEffect(() => () => rec.current?.stop(), []);

  function toggleMic() {
    if (rec.current) {
      rec.current.stop();
      return;
    }
    const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
    const SR = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!SR) {
      setHint("Tipp auf der Tastatur aufs Mikrofon und sprich.");
      box.current?.focus();
      return;
    }
    const r = new SR();
    r.lang = "de-DE";
    r.interimResults = true;
    r.continuous = true;
    const before = value ? value.replace(/\s*$/, " ") : "";
    r.onresult = (e) => {
      onChange(before + Array.from(e.results, (res) => res[0].transcript).join(" "));
    };
    r.onerror = () => {
      setHint("Sprechen klappt hier nicht. Tipp auf der Tastatur aufs Mikrofon.");
    };
    r.onend = () => {
      rec.current = null;
      setListening(false);
    };
    try {
      r.start();
      rec.current = r;
      setListening(true);
      setHint("");
    } catch {
      box.current?.focus();
    }
  }

  function submit() {
    rec.current?.stop();
    onSend(value);
  }

  return (
    <form
      className={`ask ${center ? "center" : ""}`}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label className="field-line">
        <span className="sr-only">Nachricht an YoMa</span>
        <textarea
          ref={box}
          rows={1}
          value={value}
          placeholder={hint || (center ? "Schreib es hier hin …" : "Schreib YoMa …")}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <button type="submit" className="send" disabled={busy || !value.trim()} aria-label="Abschicken">
          <Icon name="send" size={22} />
        </button>
      </label>
      <button
        type="button"
        className={`speak ${listening ? "on" : ""} ${center ? "wide" : ""}`}
        onClick={toggleMic}
        aria-pressed={listening}
        aria-label={listening ? "Fertig gesprochen" : "Sprechen"}
      >
        <Icon name="mic" size={22} />
        {center && <span>{listening ? "Fertig" : "Sprechen"}</span>}
      </button>
    </form>
  );
}
