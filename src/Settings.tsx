import { useState, useEffect, useRef } from "react";
import {
  numericDraft,
  settings,
  templates,
  rosterPaste,
  type Config,
} from "./royale";
export function Settings({
  initial,
  commit,
}: {
  initial: Config;
  commit: (c: Config, create: boolean) => Promise<void>;
}) {
  const [c, set] = useState(initial),
    [paste, write] = useState("");
  const [base, rebase] = useState(initial);
  const latest = useRef({ c, paste });
  latest.current = { c, paste };
  // safeParse: a legacy or hand-edited doc must not crash the admin view.
  const canonical = (v: Config) => {
    const r = settings.safeParse(v);
    return JSON.stringify(r.success ? r.data : v);
  };
  // NaN (a cleared number field) must count as an edit, not as null.
  const raw = (v: Config) =>
    JSON.stringify(v, (_, x) => (Number.isNaN(x) ? "NaN" : x));
  const changed = canonical(base) !== canonical(initial);
  const dirty = raw(c) !== raw(base) || !!paste;
  function reload() {
    set(initial);
    rebase(initial);
    write("");
  }
  useEffect(() => {
    if (changed && !dirty) reload();
  }, [changed, dirty, initial]);
  function patch(values: Partial<Config>) {
    set({ ...c, ...values });
  }
  function submit(create = false) {
    try {
      if (changed && !create)
        throw Error("Settings changed elsewhere. Reload before saving.");
      const parsed = settings.parse(c),
        sent = { c, paste };
      commit(parsed, create)
        .then(() => {
          // A new slug remounts this form; the same slug (first setup) must
          // still rebase so the saved doc doesn't look like a remote change.
          rebase(parsed);
          // Keep edits made while the save or confirm dialog was open.
          if (
            latest.current.c === sent.c &&
            latest.current.paste === sent.paste
          ) {
            set(parsed);
            write("");
          }
        })
        .catch((e) => alert(String(e)));
    } catch (e) {
      alert(String(e));
    }
  }
  const fields = {
    title: "Session",
    date: "Date",
    time: "Start with timezone (ISO or TBA)",
    end: "End with timezone (ISO, optional)",
    prizes: "Prize split",
    map: "Map path (blank hides)",
    games: "Games",
    perElim: "Points per elimination",
    winners: "Win slots",
    consistency: "Points slots",
  };
  const ties = ["wins", "avgElims", "avgPlace", "elims"] as const;
  return (
    <details open={!initial.duos.length}>
      <summary>Session settings & roster</summary>
      {changed && dirty && (
        <div role="alert" className="notice">
          Settings changed elsewhere. Your edits are still here.{" "}
          <button onClick={reload}>Reload saved settings</button>
        </div>
      )}
      <p>
        Editable default · Duos Reload Cash Cup (Build). Templates replace
        scoring only.
      </p>
      {templates.map((t, i) => (
        <div key={t.label}>
          <button
            onClick={() => {
              if (confirm("Replace current placement and elimination points?"))
                patch(t.points as Partial<Config>);
            }}
          >
            {t.label}
          </button>{" "}
          <a href={t.source}>
            {t.window} · {t.date}
          </a>
        </div>
      ))}
      {Object.entries(fields).map(([k, label]) => (
        <label key={k}>
          {label}
          <input
            type={
              ["games", "perElim", "winners", "consistency"].includes(k)
                ? "number"
                : "text"
            }
            value={Number.isNaN(c[k]) ? "" : (c[k] ?? "")}
            onChange={(e) =>
              patch({
                [k]:
                  e.target.type === "number"
                    ? numericDraft(e.target.value)
                    : e.target.value,
              })
            }
          />
        </label>
      ))}
      <p>
        <label>
          Public markers
          <input
            type="checkbox"
            checked={c.visible}
            onChange={(e) => patch({ visible: e.target.checked })}
          />
        </label>
        <label>
          Repeat win passes down
          <select
            value={String(c.passDown)}
            onChange={(e) =>
              patch({
                passDown:
                  e.target.value === "null" ? null : e.target.value === "true",
              })
            }
          >
            <option value="null">TBA</option>
            <option value="true">Yes</option>
            <option value="false">No</option>
          </select>
        </label>
      </p>
      <label>
        Cap enabled
        <input
          type="checkbox"
          checked={c.cap !== null}
          onChange={(e) => patch({ cap: e.target.checked ? 10 : null })}
        />
      </label>
      {c.cap !== null && (
        <label>
          {c.cap} per match
          <input
            type="number"
            value={Number.isNaN(c.cap) ? "" : c.cap}
            onChange={(e) => patch({ cap: numericDraft(e.target.value) })}
          />
        </label>
      )}{" "}
      Extra eliminations count toward stats only.
      <h3>Points by placement</h3>
      <div className="places">
        {c.placement.map((v, i) => (
          <label key={i}>
            #{i + 1}
            <input
              type="number"
              value={Number.isNaN(v) ? "" : v}
              onChange={(e) =>
                patch({
                  placement: c.placement.map((n, j) =>
                    j === i ? numericDraft(e.target.value) : n,
                  ),
                })
              }
            />
          </label>
        ))}
      </div>
      <button onClick={() => patch({ placement: [...c.placement, 0] })}>
        Add place
      </button>
      <button onClick={() => patch({ placement: c.placement.slice(0, -1) })}>
        Remove last
      </button>
      <h3>Tiebreak order</h3>
      {ties.map((_, i) => (
        <label key={i}>
          {i + 1}
          <select
            value={c.ties[i] || ""}
            onChange={(e) => {
              const next = c.ties.filter((k) => k !== e.target.value);
              if (e.target.value)
                next.splice(i, 0, e.target.value as (typeof ties)[number]);
              else next.splice(i, 1);
              patch({ ties: next });
            }}
          >
            <option value="">Off</option>
            {ties.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
      ))}
      <p>Average time alive unavailable. Review remaining ties manually.</p>
      <h3>Roster</h3>
      <textarea
        placeholder="Paste spreadsheet columns: Name 1, Name 2, optional Epic ID 1, Epic ID 2, country 1, country 2"
        value={paste}
        onChange={(e) => write(e.target.value)}
      />
      <button
        onClick={() => {
          try {
            patch({ duos: [...c.duos, ...rosterPaste(paste)] });
            write("");
          } catch (e) {
            alert(String(e));
          }
        }}
      >
        Append pasted rows
      </button>
      {c.duos.map((d, i) => (
        <div key={d.key} className="roster">
          {d.players.map((p, j) => (
            <label key={j}>
              Duo {i + 1} · Player {j + 1}
              {["name", "id", "country"].map((k) => (
                <input
                  key={k}
                  placeholder={k === "country" ? "Country (2 letters)" : k}
                  value={p[k] || ""}
                  onChange={(e) => {
                    const duos = structuredClone(c.duos);
                    if (k === "country" && !e.target.value)
                      delete duos[i].players[j].country;
                    else
                      duos[i].players[j][k] =
                        e.target.value || (k === "id" ? null : "");
                    patch({ duos });
                  }}
                />
              ))}
            </label>
          ))}
          <button
            onClick={() => patch({ duos: c.duos.filter((a) => a !== d) })}
          >
            Remove
          </button>
        </div>
      ))}
      <button
        onClick={() =>
          patch({
            duos: [
              ...c.duos,
              {
                key: crypto.randomUUID(),
                players: [
                  { name: "", id: null },
                  { name: "", id: null },
                ],
              },
            ],
          })
        }
      >
        Add duo
      </button>
      <button onClick={() => submit()}>Save session</button>
      <button onClick={() => submit(true)}>Create as new session</button>
    </details>
  );
}
