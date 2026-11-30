"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Settings } from "@/lib/settings";
import type { KidWeekStats, StoredReport } from "@/lib/report";
import type { Kid } from "@/lib/kids";
import { Logo } from "./Logo";
import { Icon, type IconName } from "./Icon";

export interface Alert {
  id: number;
  category: string;
  direction: "input" | "output";
  action: string;
  seen: number;
  createdAt: string;
  kidName: string | null;
}

export type KidWithStats = Kid & { stats: KidWeekStats };

const CATEGORY_LABELS: Record<string, { label: string; tone: "bad" | "warn" | "" }> = {
  kummer: { label: "Kummer-Signal", tone: "bad" },
  unangemessen: { label: "Unpassendes Thema", tone: "warn" },
  umgehung: { label: "Regeln umgehen", tone: "warn" },
  persoenliche_daten: { label: "Persönliche Daten", tone: "warn" },
  abgelehnt: { label: "Antwort abgelehnt", tone: "" },
};

function formatDate(sqlDate: string): string {
  return new Date(`${sqlDate.replace(" ", "T")}Z`).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" });
}

export function ParentDashboard(props: {
  initialSettings: Settings;
  initialKids: KidWithStats[];
  alerts: Alert[];
  costUsd: number;
  reports: StoredReport[];
  modes: { id: string; title: string; icon: IconName }[];
}) {
  const router = useRouter();
  const [settings, setSettings] = useState(props.initialSettings);
  const [saved, setSaved] = useState("");
  const [kids, setKids] = useState(props.initialKids);
  const [reportKidId, setReportKidId] = useState<number | null>(props.initialKids[0]?.id ?? null);
  const [reports, setReports] = useState(props.reports);
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState("");
  const unseenKummer = props.alerts.filter((a) => !a.seen && a.category === "kummer");
  const kummerNames = [...new Set(unseenKummer.map((a) => a.kidName).filter(Boolean))].join(" und ");

  async function save(update: Partial<Settings>) {
    const next = { ...settings, ...update };
    setSettings(next);
    setSaved("Speichert …");
    const res = await fetch("/api/parent/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(update),
    });
    setSaved(res.ok ? "Gespeichert ✓" : "Speichern fehlgeschlagen");
  }

  async function makeReport() {
    if (reportKidId === null) return;
    setReportBusy(true);
    setReportError("");
    const res = await fetch("/api/parent/report", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kidId: reportKidId }),
    });
    const data = await res.json().catch(() => ({}));
    setReportBusy(false);
    if (res.ok) setReports([data.report, ...reports]);
    else setReportError(data.error ?? "Fehler beim Erstellen.");
  }

  async function markSeen() {
    await fetch("/api/parent/alerts", { method: "POST" });
    router.refresh();
  }

  async function logout() {
    await fetch("/api/logout", { method: "POST" });
    router.replace("/");
    router.refresh();
  }

  const reportKid = kids.find((k) => k.id === reportKidId) ?? null;
  const latest = reports.find((r) => r.kidId === reportKidId);

  return (
    <main className="page stack">
      <header className="topbar">
        <div className="brand">
          <span className="dot">
            <Logo size={26} />
          </span>
          Eltern-Bereich
        </div>
        <button className="secondary" onClick={logout}>
          Abmelden
        </button>
      </header>

      {unseenKummer.length > 0 && (
        <div className="card banner">
          <h2>Bitte sprich mit {kummerNames || "deinem Kind"}</h2>
          <p>
            YoMa hat in letzter Zeit {unseenKummer.length === 1 ? "ein Kummer-Signal" : `${unseenKummer.length} Kummer-Signale`} erkannt. Die Inhalte
            bleiben privat, YoMa hat einfühlsam geantwortet und auf die Nummer gegen Kummer (116 111) hingewiesen. Ein ruhiges
            Gespräch ist jetzt wahrscheinlich das Wichtigste.
          </p>
          <button className="secondary" onClick={markSeen}>
            Gesehen
          </button>
        </div>
      )}

      <section className="grid">
        <div className="card">
          <p className="muted small">Kosten letzte 7 Tage, alle Kinder (geschätzt)</p>
          <div className="stat">{props.costUsd.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $</div>
          <p className="muted small">Monatsbudget: {settings.monthlyBudgetUsd} $</p>
        </div>
        <div className="card">
          <p className="muted small">Zugang</p>
          <div className="stat row">
            <Icon name={settings.paused ? "pause" : "play"} size={28} /> {settings.paused ? "Pausiert" : "Aktiv"}
          </div>
          <button className={settings.paused ? "" : "secondary"} onClick={() => save({ paused: !settings.paused })}>
            {settings.paused ? "Fortsetzen" : "Pause"}
          </button>
        </div>
      </section>

      <KidsSection kids={kids} setKids={setKids} />

      <section className="card stack">
        <div className="row spread">
          <h2>Wochenbericht</h2>
          <button onClick={makeReport} disabled={reportBusy || !reportKid}>
            {reportBusy ? "Wird erstellt …" : reportKid ? `Bericht für ${reportKid.name} erstellen` : "Neuen Bericht erstellen"}
          </button>
        </div>
        {kids.length > 1 && (
          <div className="history">
            {kids.map((k) => (
              <button
                key={k.id}
                className={k.id === reportKidId ? "" : "secondary"}
                onClick={() => {
                  setReportKidId(k.id);
                  setReportError("");
                }}
              >
                {k.name}
              </button>
            ))}
          </div>
        )}
        <p className="muted small">
          Der Bericht fasst Themen und Lernfortschritt zusammen. Die Chats selbst kannst du hier bewusst nicht lesen.
        </p>
        {reportError && <p className="error">{reportError}</p>}
        {latest ? (
          <div className="stack">
            <p className="muted small">Erstellt am {formatDate(latest.createdAt.replace("T", " ").slice(0, 19))}</p>
            <p>{latest.report.zusammenfassung}</p>
            <h3>Themen</h3>
            <ul className="clean">
              {latest.report.themen.map((t, i) => (
                <li key={i}>
                  <strong>{t.titel}:</strong> {t.beschreibung}
                </li>
              ))}
            </ul>
            <h3>Gelernt und geübt</h3>
            <ul className="clean">
              {latest.report.gelernt.map((g, i) => (
                <li key={i}>{g}</li>
              ))}
            </ul>
            <h3>Stärken</h3>
            <p>{latest.report.staerken}</p>
            <h3>Ideen für euch</h3>
            <ul className="clean">
              {latest.report.anregungen.map((a, i) => (
                <li key={i}>{a}</li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="muted">
            {reportKid
              ? `Noch kein Bericht für ${reportKid.name}. Tippe auf den Knopf, sobald ${reportKid.name} Yomakr genutzt hat.`
              : "Leg zuerst oben ein Kind an."}
          </p>
        )}
      </section>

      <section className="card stack">
        <div className="row spread">
          <h2>Einstellungen</h2>
          <span className="muted small">{saved}</span>
        </div>
        <div className="grid">
          <div className="field">
            <label htmlFor="from">Erlaubt ab</label>
            <input id="from" type="time" value={settings.allowedFrom} onChange={(e) => save({ allowedFrom: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="until">Erlaubt bis</label>
            <input id="until" type="time" value={settings.allowedUntil} onChange={(e) => save({ allowedUntil: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="budget">Monatsbudget (US-Dollar)</label>
            <input
              id="budget"
              type="number"
              min={0}
              max={500}
              value={settings.monthlyBudgetUsd}
              onChange={(e) => save({ monthlyBudgetUsd: Number(e.target.value) })}
            />
          </div>
        </div>
        <div className="field">
          <label>Freigeschaltete Modi</label>
          {props.modes.map((m) => (
            <label key={m.id} className="toggle">
              <input
                type="checkbox"
                checked={settings.enabledModes.includes(m.id)}
                onChange={(e) =>
                  save({
                    enabledModes: e.target.checked
                      ? [...settings.enabledModes, m.id]
                      : settings.enabledModes.filter((x) => x !== m.id),
                  })
                }
              />
              <Icon name={m.icon} size={20} /> {m.title}
            </label>
          ))}
        </div>
        <div className="field">
          <label htmlFor="rules">Zusätzliche Regeln für YoMa</label>
          <textarea
            id="rules"
            rows={3}
            placeholder="z. B. Bitte keine Themen rund um Horrorfilme. Er interessiert sich sehr für Weltraum."
            defaultValue={settings.extraRules}
            onBlur={(e) => e.target.value !== settings.extraRules && save({ extraRules: e.target.value })}
          />
        </div>
      </section>

      <section className="card stack">
        <div className="row spread">
          <h2>Hinweise</h2>
          {props.alerts.some((a) => !a.seen) && (
            <button className="secondary" onClick={markSeen}>
              Alle gesehen
            </button>
          )}
        </div>
        <p className="muted small">Nur Art und Zeitpunkt, ohne Chat-Inhalt.</p>
        {props.alerts.length === 0 ? (
          <p className="muted">Keine Hinweise. 👍</p>
        ) : (
          <ul className="clean">
            {props.alerts.map((a) => {
              const info = CATEGORY_LABELS[a.category] ?? { label: a.category, tone: "" };
              return (
                <li key={a.id} style={{ marginBottom: 6, fontWeight: a.seen ? 400 : 600 }}>
                  <span className={`pill ${info.tone}`}>{info.label}</span> {a.kidName ? `${a.kidName} · ` : ""}
                  {formatDate(a.createdAt)} · {a.action}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}

async function sendJson(url: string, method: string, body?: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { ok: res.ok, data: await res.json().catch(() => ({})) };
}

const onlyDigits = (value: string, max: number) => value.replace(/\D/g, "").slice(0, max);

/** Kinder anlegen und bearbeiten: Name, PIN, Alter, Klasse und Tageslimit. */
function KidsSection({ kids, setKids }: { kids: KidWithStats[]; setKids: (kids: KidWithStats[]) => void }) {
  const [adding, setAdding] = useState(kids.length === 0);
  const [draft, setDraft] = useState({ name: "", pin: "", alter: "", klasse: "" });
  const [error, setError] = useState("");

  async function add() {
    setError("");
    const { ok, data } = await sendJson("/api/parent/kids", "POST", draft);
    if (!ok) return setError(String(data.error ?? "Speichern fehlgeschlagen."));
    setKids([...kids, { ...(data.kid as Kid), stats: { conversations: 0, messages: 0 } }]);
    setDraft({ name: "", pin: "", alter: "", klasse: "" });
    setAdding(false);
  }

  return (
    <section className="card stack">
      <div className="row spread">
        <h2>Kinder</h2>
        {!adding && (
          <button className="secondary" onClick={() => setAdding(true)}>
            <Icon name="plus" size={20} /> Kind hinzufügen
          </button>
        )}
      </div>
      <p className="muted small">
        Jedes Kind meldet sich mit seiner eigenen PIN an und hat eigene Chats und ein eigenes Tageslimit. Alter und Klasse
        helfen YoMa, passend zu erklären.
      </p>
      {kids.map((kid) => (
        <KidCard
          key={kid.id}
          kid={kid}
          onChange={(next) => setKids(kids.map((k) => (k.id === kid.id ? { ...k, ...next } : k)))}
          onDelete={() => setKids(kids.filter((k) => k.id !== kid.id))}
        />
      ))}
      {adding && (
        <form
          className="kid stack"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <h3>Neues Kind</h3>
          <div className="grid">
            <div className="field">
              <label htmlFor="new-name">Vorname</label>
              <input id="new-name" value={draft.name} maxLength={30} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="new-pin">PIN (4 Ziffern)</label>
              <input
                id="new-pin"
                inputMode="numeric"
                autoComplete="off"
                value={draft.pin}
                onChange={(e) => setDraft({ ...draft, pin: onlyDigits(e.target.value, 4) })}
              />
            </div>
            <div className="field">
              <label htmlFor="new-alter">Alter</label>
              <input id="new-alter" inputMode="numeric" value={draft.alter} onChange={(e) => setDraft({ ...draft, alter: onlyDigits(e.target.value, 2) })} />
            </div>
            <div className="field">
              <label htmlFor="new-klasse">Klasse</label>
              <input id="new-klasse" inputMode="numeric" value={draft.klasse} onChange={(e) => setDraft({ ...draft, klasse: onlyDigits(e.target.value, 2) })} />
            </div>
          </div>
          {error && <p className="error">{error}</p>}
          <div className="row">
            <button type="submit" disabled={!draft.name.trim() || draft.pin.length !== 4}>
              Anlegen
            </button>
            {kids.length > 0 && (
              <button type="button" className="ghost" onClick={() => setAdding(false)}>
                Abbrechen
              </button>
            )}
          </div>
        </form>
      )}
    </section>
  );
}

function KidCard({
  kid,
  onChange,
  onDelete,
}: {
  kid: KidWithStats;
  onChange: (next: Partial<KidWithStats>) => void;
  onDelete: () => void;
}) {
  const [status, setStatus] = useState("");
  const [pin, setPin] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function save(update: Partial<Kid> & { pin?: string }) {
    setStatus("Speichert …");
    const { ok, data } = await sendJson(`/api/parent/kids/${kid.id}`, "PUT", update);
    if (!ok) return setStatus(String(data.error ?? "Speichern fehlgeschlagen"));
    onChange(data.kid as Kid);
    setStatus(update.pin ? "Neue PIN gespeichert ✓" : "Gespeichert ✓");
  }

  async function remove() {
    const { ok } = await sendJson(`/api/parent/kids/${kid.id}`, "DELETE");
    if (ok) onDelete();
    else setStatus("Entfernen fehlgeschlagen");
  }

  return (
    <div className="kid stack">
      <div className="row spread">
        <h3>{kid.name}</h3>
        <span className="muted small">{status}</span>
      </div>
      <p className="muted small">
        Letzte 7 Tage: {kid.stats.messages} Nachrichten in {kid.stats.conversations} Gesprächen
      </p>
      <div className="grid">
        <div className="field">
          <label htmlFor={`name-${kid.id}`}>Vorname</label>
          <input
            id={`name-${kid.id}`}
            defaultValue={kid.name}
            maxLength={30}
            onBlur={(e) => e.target.value.trim() && e.target.value !== kid.name && save({ name: e.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor={`limit-${kid.id}`}>Nachrichten pro Tag</label>
          <input
            id={`limit-${kid.id}`}
            type="number"
            min={0}
            max={1000}
            defaultValue={kid.dailyMessageLimit}
            onBlur={(e) => Number(e.target.value) !== kid.dailyMessageLimit && save({ dailyMessageLimit: Number(e.target.value) })}
          />
        </div>
        <div className="field">
          <label htmlFor={`alter-${kid.id}`}>Alter</label>
          <input
            id={`alter-${kid.id}`}
            inputMode="numeric"
            defaultValue={kid.alter}
            onChange={(e) => (e.target.value = onlyDigits(e.target.value, 2))}
            onBlur={(e) => e.target.value !== kid.alter && save({ alter: e.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor={`klasse-${kid.id}`}>Klasse</label>
          <input
            id={`klasse-${kid.id}`}
            inputMode="numeric"
            defaultValue={kid.klasse}
            onChange={(e) => (e.target.value = onlyDigits(e.target.value, 2))}
            onBlur={(e) => e.target.value !== kid.klasse && save({ klasse: e.target.value })}
          />
        </div>
      </div>
      <div className="row wrap">
        <input
          className="pin-input"
          inputMode="numeric"
          autoComplete="off"
          placeholder="Neue PIN"
          aria-label={`Neue PIN für ${kid.name}`}
          value={pin}
          onChange={(e) => setPin(onlyDigits(e.target.value, 4))}
        />
        <button
          className="secondary"
          disabled={pin.length !== 4}
          onClick={async () => {
            await save({ pin });
            setPin("");
          }}
        >
          PIN ändern
        </button>
        <span className="spacer" />
        {confirmDelete ? (
          <>
            <span className="small">Alle Chats von {kid.name} werden gelöscht.</span>
            <button className="danger" onClick={remove}>
              Wirklich entfernen
            </button>
            <button className="ghost" onClick={() => setConfirmDelete(false)}>
              Abbrechen
            </button>
          </>
        ) : (
          <button className="ghost" onClick={() => setConfirmDelete(true)}>
            Entfernen
          </button>
        )}
      </div>
    </div>
  );
}
