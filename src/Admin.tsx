import { useState, useEffect } from "react";
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  orderBy,
  limit,
} from "firebase/firestore";
import { db } from "./client";
import { save, type Public } from "./store";
import {
  contract,
  settings,
  templates,
  result,
  type Match,
  type Config,
} from "./royale";
const json = (v: unknown) => JSON.stringify(v, null, 2);
function manual(c: Config): Match {
  return {
    schemaVersion: 1,
    source: "manual",
    matchId: crypto.randomUUID(),
    fileSha256: null,
    startedAt: null,
    durationMs: null,
    gameVersion: null,
    playlist: null,
    complete: false,
    warnings: [],
    teams: c.duos.map((d, i) => ({
      teamIndex: i + 1,
      placement: null,
      players: d.players.map((p) => ({
        displayName: p.name,
        epicAccountId: p.id,
        isBot: false,
        eliminations: null,
      })),
    })),
  };
}
export default function Admin({
  sid,
  data,
  actor,
  select,
}: {
  sid: string;
  data: Public;
  actor: string;
  select: (s: string) => void;
}) {
  const { config: c, games } = data;
  const [revision, base] = useState(data.revision),
    [configRevision, setConfigRevision] = useState(data.revision);
  const [busy, lock] = useState(false);
  async function commit(input: Parameters<typeof save>[3]) {
    lock(true);
    try {
      const action = await save(db, sid, actor, {
        ...input,
        revision: input.config ? configRevision : revision,
      });
      base(data.revision + 1);
      if (input.config || configRevision === data.revision)
        setConfigRevision(data.revision + 1);
      edit("");
      show("");
      alert(action + " saved");
    } finally {
      lock(false);
    }
  }
  const [draft, set] = useState(json(c)),
    [raw, edit] = useState(""),
    [key, pick] = useState(""),
    [notes, note] = useState(""),
    [preview, show] = useState(""),
    [log, history] = useState<string[]>([]);
  useEffect(
    () =>
      onSnapshot(
        query(
          collection(db, "sessions", sid, "audit"),
          orderBy("at", "desc"),
          limit(15),
        ),
        (s) =>
          history(
            s.docs.map((d) => {
              const a = d.data();
              return [a.at?.toDate().toLocaleString(), a.actor, a.action].join(
                " · ",
              );
            }),
          ),
      ),
    [sid],
  );
  async function run(fn: () => unknown) {
    try {
      await fn();
    } catch (e) {
      alert(String(e));
    }
  }
  function change(m: Match) {
    edit(json(m));
    show("");
  }
  let m: Match;
  try {
    m = contract.parse(JSON.parse(raw));
  } catch {}
  function previewMatch() {
    const parsed = contract.parse(JSON.parse(raw));
    const existing = Object.entries(games).find(
      ([, g]) =>
        parsed.matchId && g.matchId === parsed.matchId && g.status === "review",
    );
    if (!key && existing) {
      if (parsed.fileSha256 && existing[1].fileSha256 === parsed.fileSha256)
        throw Error("Duplicate recording");
      show(
        json({
          status: "review",
          action:
            "Attach recording to " + existing[0] + " and check for conflicts",
        }),
      );
      return;
    }
    let issues: string[] = [];
    const game = result(
      c,
      games,
      parsed,
      key,
      false,
      (list) => (issues = list),
    );
    show(json({ ...game, issues }));
  }
  const roster = manual(c).teams;
  function load(v: Match, k = "", n = "") {
    base(data.revision);
    pick(k);
    note(n);
    change(v);
  }
  return (
    <section>
      <h2>Event desk</h2>
      {busy && <p>Saving…</p>}
      {!busy && revision !== data.revision && (
        <p>
          Session updated. Your draft is preserved. Copy any edits before
          reopening the match or{" "}
          <button
            onClick={() => {
              set(json(c));
              setConfigRevision(data.revision);
              base(data.revision);
              edit("");
            }}
          >
            Reload settings
          </button>
        </p>
      )}
      <details open={!revision}>
        <summary>Session settings & duo roster</summary>
        <p>
          Edit the JSON below. Each duo needs a permanent key and two players.
          Use null for unknown IDs. Map accepts a local image path or an empty
          string to hide. Visible shares drops publicly. Placement starts at
          first place. Ties accept wins, avgElims, avgPlace and elims, in order.
        </p>
        <button
          onClick={() =>
            run(() => {
              const d = JSON.parse(draft);
              d.duos.push({
                key: crypto.randomUUID(),
                players: [
                  { name: "", id: null },
                  { name: "", id: null },
                ],
              });
              set(json(d));
            })
          }
        >
          Add duo
        </button>
        <label>
          Import duos JSON{" "}
          <input
            type="file"
            onChange={(e) =>
              run(async () => {
                const f = e.target.files[0];
                set(
                  json({
                    ...JSON.parse(draft),
                    duos: JSON.parse(await f.text()),
                  }),
                );
              })
            }
          />
        </label>
        <p>Copy points only · event game count and tiebreaks stay editable</p>
        {templates.map((t) => (
          <button
            key={t.label}
            title={String(t.window)}
            onClick={() =>
              run(() => set(json({ ...JSON.parse(draft), ...t.points })))
            }
          >
            {t.label}
          </button>
        ))}
        <textarea
          aria-label="Session JSON"
          value={draft}
          onChange={(e) => set(e.target.value)}
        />
        <button
          onClick={() =>
            run(() =>
              commit({ config: settings.parse(JSON.parse(draft)), revision }),
            )
          }
        >
          Save session
        </button>
        <button
          onClick={() =>
            run(async () => {
              const id = prompt("New session slug");
              if (!id || !/^[a-z0-9-]{1,40}$/.test(id)) return;
              await save(db, id, actor, {
                config: settings.parse(JSON.parse(draft)),
                revision: 0,
              });
              select(id);
            })
          }
        >
          Create as new session
        </button>
      </details>
      {revision > 0 && (
        <>
          <h3>Review & results</h3>
          {Object.entries(games).map(([k, g]) => (
            <button
              key={k}
              onClick={() =>
                run(async () => {
                  const d = (
                    await getDoc(doc(db, "sessions", sid, "private", k))
                  ).data();
                  load(
                    d.raw,
                    k,
                    [d.hashes.length + " recordings", ...d.conflicts].join(
                      " • ",
                    ),
                  );
                })
              }
            >
              {g.status} · {g.matchId?.slice(0, 12) || k.slice(0, 8)}
            </button>
          ))}
          <p>
            <button onClick={() => load(manual(c))}>
              Enter from screenshot
            </button>{" "}
            Upload v1{" "}
            <input
              type="file"
              onChange={(e) =>
                run(async () =>
                  load(
                    contract.parse(JSON.parse(await e.target.files[0].text())),
                  ),
                )
              }
            />
          </p>
          {raw && (
            <>
              <p>{notes}</p>
              {m && (
                <>
                  {m.warnings.map((w, i) => (
                    <p key={i}>{w.message}</p>
                  ))}
                  <p>
                    Assign a duo in player order. Verify both elimination counts
                    before publishing.
                  </p>
                  {m.teams.map((t, i) => (
                    <div className="entry" key={i}>
                      <div>
                        Team {t.teamIndex} ·
                        {t.players
                          .map(
                            (p) =>
                              p.displayName || p.epicAccountId || "Anonymous",
                          )
                          .join(" + ")}
                        <select
                          aria-label="Assign duo"
                          tabIndex={-1}
                          value=""
                          onChange={(e) => {
                            const pair = roster[+e.target.value];
                            t.players = pair.players.map((p, j) => ({
                              ...p,
                              eliminations: t.players[j]?.eliminations ?? null,
                            }));
                            change(m);
                          }}
                        >
                          <option disabled value="">
                            Resolve…
                          </option>
                          {c.duos.map((d, j) => (
                            <option key={d.key} value={j}>
                              {d.players.map((p) => p.name).join(" + ")}
                            </option>
                          ))}
                        </select>
                      </div>
                      {[
                        t.placement,
                        ...t.players.map((p) => p.eliminations),
                      ].map((n, j) => (
                        <input
                          key={j}
                          type="number"
                          min={j ? 0 : 1}
                          max={j ? 10000 : 100}
                          placeholder={j ? "K" + j : "#"}
                          aria-label={j ? "Elims " + j : "Place"}
                          value={n ?? ""}
                          onChange={(e) => {
                            const v =
                              e.target.value === "" ? null : +e.target.value;
                            if (j) t.players[j - 1].eliminations = v;
                            else t.placement = v;
                            change(m);
                          }}
                        />
                      ))}
                      <button
                        tabIndex={-1}
                        aria-label="Remove team"
                        onClick={() => {
                          m.teams.splice(i, 1);
                          change(m);
                        }}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  <button
                    onClick={() => {
                      m.teams.push({
                        teamIndex:
                          Math.max(0, ...m.teams.map((t) => t.teamIndex)) + 1,
                        placement: null,
                        players: [],
                      });
                      change(m);
                    }}
                  >
                    Add missing team
                  </button>
                  <label>
                    <input
                      type="checkbox"
                      checked={m.complete}
                      onChange={(e) => {
                        m.complete = e.target.checked;
                        change(m);
                      }}
                    />{" "}
                    I verified all teams and resolved conflicts
                  </label>
                </>
              )}
              <details>
                <summary>Raw contract</summary>
                <textarea
                  value={raw}
                  onChange={(e) => {
                    show("");
                    edit(e.target.value);
                  }}
                />
              </details>
              <button onClick={() => run(previewMatch)}>Preview</button>
              {preview && (
                <>
                  <pre>{preview}</pre>
                  <button
                    onClick={() =>
                      run(() => commit({ match: m, key, revision }))
                    }
                  >
                    Confirm {JSON.parse(preview).status}
                  </button>
                </>
              )}
              {key && (
                <button
                  onClick={() =>
                    run(
                      () =>
                        confirm("Void this match?") &&
                        commit({ match: m, key, revision, voided: true }),
                    )
                  }
                >
                  Void
                </button>
              )}
            </>
          )}
        </>
      )}
      <details>
        <summary>Audit history</summary>
        {log.map((s, i) => (
          <p key={i}>{s}</p>
        ))}
      </details>
    </section>
  );
}
