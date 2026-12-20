import { listen } from "./live";
import { useState, useEffect } from "react";
import {
  collection,
  doc,
  getDoc,
  query,
  orderBy,
  limit,
} from "firebase/firestore";
import { db } from "./client";
import { EligibilityWarning, save, type Public } from "./store";
import {
  matchedDuo,
  settings,
  contract,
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
import { Settings } from "./Settings";
import { assignPair } from "./royale";
type Draft = {
  match: Match;
  key: string;
  order: number;
  expectedVersion?: number;
  expectedConfig: Config;
  notes: string;
};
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
  const { config: c, revision } = data;
  const [privateGames, index] = useState<Public["games"]>({});
  const [indexState, indexStatus] = useState("Loading…"),
    [auditState, auditStatus] = useState("Loading…");
  // A game moves between the public doc and private/index in one transaction,
  // but the two listeners can deliver it separately: keep the newer copy.
  const games: Public["games"] = { ...privateGames };
  for (const [k, g] of Object.entries(data.games))
    if (!games[k] || (g.version ?? 0) >= (games[k].version ?? 0)) games[k] = g;
  const indexReady = indexState === "";
  useEffect(
    () =>
      listen(
        doc(db, "sessions", sid, "private", "index"),
        (s) => index(s.data()?.games ?? {}),
        indexStatus,
      ),
    [sid],
  );
  async function persist(id: string, input: Parameters<typeof save>[3]) {
    try {
      return await save(db, id, actor, input);
    } catch (e) {
      if (!(e instanceof EligibilityWarning)) throw e;
      if (!confirm(e.message + "\nContinue with this eligibility exception?"))
        throw Error("Cancelled. No changes saved.");
      return save(db, id, actor, { ...input, confirmed: e.message });
    }
  }
  const storage = "royale:" + actor + ":" + sid;
  const [draft, set] = useState<Draft | null>(() => {
      try {
        const d = JSON.parse(localStorage.getItem(storage) || "null");
        if (
          !d ||
          typeof d.key !== "string" ||
          typeof d.notes !== "string" ||
          !Number.isFinite(d.order) ||
          !settings.safeParse(d.expectedConfig).success ||
          !Array.isArray(d.match?.teams)
        )
          return null;
        const relaxed = {
          ...d.match,
          teams: d.match.teams.map((t) => ({
            ...t,
            placement: null,
            players: t.players.map((p) => ({ ...p, eliminations: null })),
          })),
        };
        if (
          !contract.safeParse(relaxed).success ||
          d.match.teams.some((t) =>
            [t.placement, ...t.players.map((p) => p.eliminations)].some(
              (v) => v !== null && typeof v !== "number",
            ),
          )
        )
          return null;
        return d;
      } catch {
        return null;
      }
    }),
    [preview, show] = useState(""),
    [undo, remember] = useState<{
      index: number;
      row: Match["teams"][number];
    } | null>(null),
    [resolve, pick] = useState(-1),
    [log, history] = useState<string[]>([]);
  useEffect(
    () =>
      listen(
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
        auditStatus,
      ),
    [sid],
  );
  function change(next: Draft | null) {
    set(next);
    show("");
    if (next) localStorage.setItem(storage, json(next));
    else localStorage.removeItem(storage);
  }
  function modify(fn: (d: Draft) => void) {
    const d = structuredClone(draft);
    fn(d);
    change(d);
  }
  const m = draft?.match;
  const roster = manual(c).teams;
  function load(match: Match, key = "", notes = "") {
    if (draft && !confirm("Replace the current local draft?")) return;
    const g = games[key];
    change({
      match,
      key,
      expectedVersion: g?.version,
      expectedConfig: c,
      notes,
      order:
        g?.order ??
        Array.from({ length: c.games }, (_, i) => i + 1).find(
          (n) =>
            !Object.values(games).some(
              (v) => v.order === n && v.status === "published",
            ),
        ) ??
        1,
    });
    remember(null);
    pick(-1);
  }
  async function run(fn: () => unknown) {
    try {
      await fn();
    } catch (e) {
      alert(String(e));
    }
  }
  function check() {
    if (!indexReady)
      throw Error("Review games are still loading. Try again in a moment.");
    const parsed = contract.parse(m);
    if (
      !draft.key &&
      Object.values(games).some(
        (g) =>
          parsed.matchId &&
          g.matchId === parsed.matchId &&
          g.status === "review",
      )
    ) {
      show(json({ status: "review", action: "Merge recording" }));
      return;
    }
    let issues: string[] = [];
    const game = result(
      c,
      games,
      parsed,
      draft.key,
      false,
      (v) => (issues = v),
    );
    show(json({ game: draft.order, ...game, issues }));
  }
  async function commit(voided = false) {
    if (!indexReady)
      throw Error("Review games are still loading. Try again in a moment.");
    const action = await persist(sid, {
      ...draft,
      match: contract.parse(m),
      voided,
    });
    change(null);
    remember(null);
    alert(action + " saved");
  }
  const labels = {
    published: "Published",
    review: "Needs review",
    void: "Voided",
  };
  const matches = Object.entries(games).sort(
    ([, a], [, b]) =>
      (a.order ?? Infinity) - (b.order ?? Infinity) ||
      labels[a.status].localeCompare(labels[b.status]),
  );
  return (
    <section>
      <h2>Event desk</h2>
      <Settings
        initial={c}
        commit={async (config, create) => {
          const id = create ? prompt("New session slug") : sid;
          if (id === null) throw Error("Creation cancelled.");
          if (!/^[a-z0-9-]{1,40}$/.test(id))
            throw Error(
              "Use 1–40 lowercase letters, digits or hyphens for the session slug.",
            );
          await persist(id, {
            config,
            revision: create ? 0 : revision,
          });
          select(id);
          alert("Settings saved");
        }}
      />
      {revision > 0 && (
        <>
          <h3>Review & results</h3>
          {indexState && <p role="status">{indexState}</p>}
          {matches.map(([k, g]) => {
            const conflict =
              g.order &&
              g.status !== "void" &&
              matches.some(
                ([id, other]) =>
                  id !== k &&
                  other.status !== "void" &&
                  other.order === g.order,
              );
            return (
              <button
                key={k}
                className="match-card"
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
                Game {g.order ?? "—"} · {labels[g.status]}
                {conflict && <strong>Game number conflict</strong>}
                <small title={g.matchId || k}>{g.matchId || k}</small>
              </button>
            );
          })}
          <p>
            <button onClick={() => load(manual(c))}>
              Enter from screenshot
            </button>{" "}
            <label>
              Upload replay results (.json)
              <input
                type="file"
                accept=".json,application/json"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f)
                    run(async () => {
                      if (f.size > 262144) throw Error("Maximum 256 KiB");
                      load(contract.parse(JSON.parse(await f.text())));
                    });
                }}
              />
            </label>
          </p>
          {m && (
            <>
              <p>{draft.notes}</p>
              <label>
                Game number
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={c.games}
                  value={draft.order}
                  onChange={(e) => modify((d) => (d.order = +e.target.value))}
                />
              </label>
              <p>Local draft · Placement, then eliminations in player order.</p>
              <details>
                <summary>{m.warnings.length} warnings</summary>
                {m.warnings.map((w, i) => (
                  <p key={i}>{w.message}</p>
                ))}
              </details>
              {m.teams.map((t, i) => {
                const matched = matchedDuo(c, t.players);
                return (
                  <div className="entry" key={i}>
                    <div>
                      #{t.teamIndex} ·{" "}
                      {t.players
                        .map(
                          (p) =>
                            p.displayName || p.epicAccountId || "Anonymous",
                        )
                        .join(" + ")}
                      {t.players.length > 2 ? (
                        <div className="notice">
                          Extra players block publication. Remove stale entries
                          after checking their eliminations.
                          {t.players.map((p, j) => (
                            <button
                              key={j}
                              onClick={() => {
                                if (
                                  confirm(
                                    "Remove player " +
                                      (j + 1) +
                                      " and their " +
                                      (p.eliminations ?? "unknown") +
                                      " eliminations?",
                                  )
                                )
                                  modify((d) => {
                                    d.match.teams[i].players.splice(j, 1);
                                    d.match.complete = false;
                                  });
                              }}
                            >
                              Remove {p.displayName || p.epicAccountId || j + 1}{" "}
                              ({p.eliminations ?? "?"})
                            </button>
                          ))}
                        </div>
                      ) : matched && resolve !== i ? (
                        <button tabIndex={-1} onClick={() => pick(i)}>
                          Change
                        </button>
                      ) : (
                        <select
                          value=""
                          aria-label="Assign duo"
                          onChange={(e) => {
                            try {
                              modify(
                                (d) =>
                                  (d.match.teams[i].players = assignPair(
                                    t.players,
                                    roster[+e.target.value].players,
                                  )),
                              );
                            } catch (error) {
                              alert(
                                error instanceof Error
                                  ? error.message
                                  : "Could not assign this duo.",
                              );
                            }
                            pick(-1);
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
                      )}
                    </div>
                    {[t.placement, ...t.players.map((p) => p.eliminations)].map(
                      (n, j) => (
                        <label className="score" key={j}>
                          <span>
                            {j
                              ? "Elims · " +
                                (t.players[j - 1].displayName || "P" + j)
                              : "Place"}
                          </span>
                          <input
                            type="number"
                            inputMode="numeric"
                            required
                            min={j ? 0 : 1}
                            max={j ? 10000 : 100}
                            placeholder={j ? "K" + j : "#"}
                            aria-label={
                              j
                                ? "Eliminations for " +
                                  (t.players[j - 1].displayName ||
                                    "player " + j)
                                : "Place for team " + t.teamIndex
                            }
                            value={n ?? ""}
                            onChange={(e) =>
                              modify((d) => {
                                const v =
                                  e.target.value === ""
                                    ? null
                                    : +e.target.value;
                                const row = d.match.teams[i];
                                if (j) row.players[j - 1].eliminations = v;
                                else row.placement = v;
                              })
                            }
                          />
                        </label>
                      ),
                    )}
                    {t.players.length === 2 && (
                      <button
                        tabIndex={-1}
                        onClick={() =>
                          modify((d) => {
                            const [a, b] = d.match.teams[i].players;
                            [a.eliminations, b.eliminations] = [
                              b.eliminations,
                              a.eliminations,
                            ];
                          })
                        }
                      >
                        Swap
                      </button>
                    )}
                    <button
                      tabIndex={-1}
                      aria-label="Remove team"
                      onClick={() => {
                        remember({ index: i, row: t });
                        modify((d) => d.match.teams.splice(i, 1));
                      }}
                    >
                      ×
                    </button>
                    {(!Number.isInteger(t.placement) ||
                      t.placement < 1 ||
                      t.placement > 100 ||
                      t.players.some(
                        (p) =>
                          !Number.isInteger(p.eliminations) ||
                          p.eliminations < 0 ||
                          p.eliminations > 10000,
                      )) && (
                      <small>
                        Check placement (1–100) and eliminations (0–10000)
                      </small>
                    )}
                  </div>
                );
              })}
              {undo && (
                <button
                  onClick={() => {
                    modify((d) =>
                      d.match.teams.splice(undo.index, 0, undo.row),
                    );
                    remember(null);
                  }}
                >
                  Undo removal
                </button>
              )}
              <button
                onClick={() =>
                  modify((d) =>
                    d.match.teams.push({
                      teamIndex:
                        Math.max(0, ...m.teams.map((t) => t.teamIndex)) + 1,
                      placement: null,
                      players: [],
                    }),
                  )
                }
              >
                Add missing team
              </button>
              <label className="verify">
                <input
                  type="checkbox"
                  checked={m.complete}
                  onChange={(e) =>
                    modify((d) => (d.match.complete = e.target.checked))
                  }
                />{" "}
                I verified all teams and resolved conflicts
              </label>
              <button onClick={() => run(check)}>Preview</button>
              {preview && (
                <>
                  <pre>{preview}</pre>
                  <button onClick={() => run(() => commit())}>
                    Confirm {JSON.parse(preview).status}
                  </button>
                </>
              )}
              {draft.key && (
                <button
                  onClick={() =>
                    run(() => confirm("Void match?") && commit(true))
                  }
                >
                  Void
                </button>
              )}
              <button
                onClick={() => confirm("Discard local draft?") && change(null)}
              >
                Discard draft
              </button>
            </>
          )}
        </>
      )}
      <details>
        <summary>Audit history</summary>
        {auditState && <p role="status">{auditState}</p>}
        {log.map((s, i) => (
          <p key={i}>{s}</p>
        ))}
      </details>
    </section>
  );
}
