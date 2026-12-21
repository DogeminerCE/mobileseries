import { listen } from "./live";
import { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import { onIdTokenChanged, signOut } from "firebase/auth";
import { collection, doc, setDoc, deleteDoc } from "firebase/firestore";
import { Search } from "lucide-react";
import { db, auth, demo, login } from "./client";
import { defaults, standings, type Config } from "./royale";
import type { Public } from "./store";
import Admin from "./Admin";
import "./index.css";
import "./competition.css";
function flag(country?: string) {
  return country
    ? String.fromCodePoint(
        ...Array.from(country.toUpperCase(), (x) => 127397 + x.charCodeAt(0)),
      ) + " "
    : "";
}
function Drops({
  sid,
  c,
  own,
  admin,
}: {
  sid: string;
  c: Config;
  own: string;
  admin: boolean;
}) {
  const [cursor, move] = useState({ x: 50, y: 50 });
  const [mapState, mapStatus] = useState("Loading…");
  const [team, choose] = useState(own || c.duos[0]?.key),
    [spots, set] = useState<any[]>([]);
  useEffect(() => {
    if (!c.duos.some((d) => d.key === team)) choose(own || c.duos[0]?.key);
  }, [c.duos, team, own]);
  useEffect(() => {
    if (!c.map || (!c.visible && !admin && !own)) {
      mapStatus("");
      return;
    }
    const ref = collection(db, "sessions", sid, "drops");
    if (c.visible || admin)
      return listen(
        ref,
        (s) => set(s.docs.map((d) => ({ ...d.data(), key: d.id }))),
        mapStatus,
      );
    if (own)
      return listen(
        doc(ref, own),
        (s) => set(s.exists() ? [{ ...s.data(), key: own }] : []),
        mapStatus,
      );
  }, [sid, c.map, c.visible, own, admin]);
  if (!c.map) return <section>Oasis · The drop map is not open yet.</section>;
  return (
    <section>
      <h2>Drop map</h2>
      {mapState && <p role="status">{mapState}</p>}
      <p>
        {c.visible ? "Public drops" : "Private · duo and organizers only"} ·{" "}
        {own || admin
          ? "Tap to mark your landing"
          : "Sign in with a registered Epic account to mark."}
      </p>
      {admin && (
        <select value={team} onChange={(e) => choose(e.target.value)}>
          {c.duos.map((d) => (
            <option key={d.key} value={d.key}>
              {d.players.map((p) => p.name).join(" + ")}
            </option>
          ))}
        </select>
      )}
      {(admin || own) && team && (
        <button
          onClick={() => deleteDoc(doc(db, "sessions", sid, "drops", team))}
        >
          Clear marker
        </button>
      )}
      <div
        className="island"
        tabIndex={0}
        role="button"
        aria-label="Use arrows to position and Enter to save"
        onKeyDown={(e) => {
          if (!team || !(admin || own)) return;
          if (e.key === "Enter")
            setDoc(doc(db, "sessions", sid, "drops", team), cursor);
          if (e.key.startsWith("Arrow")) {
            e.preventDefault();
            move({
              x: Math.max(
                0,
                Math.min(
                  100,
                  cursor.x +
                    Number(e.key === "ArrowRight") -
                    Number(e.key === "ArrowLeft"),
                ),
              ),
              y: Math.max(
                0,
                Math.min(
                  100,
                  cursor.y +
                    Number(e.key === "ArrowDown") -
                    Number(e.key === "ArrowUp"),
                ),
              ),
            });
          }
        }}
        onClick={(e) => {
          if (!team || !(admin || own)) return;
          const b = e.currentTarget.getBoundingClientRect();
          setDoc(doc(db, "sessions", sid, "drops", team), {
            x: (100 * (e.clientX - b.left)) / b.width,
            y: (100 * (e.clientY - b.top)) / b.height,
          }).catch(() => alert("Unable to save marker"));
        }}
      >
        <b
          className="cursor"
          style={{ left: cursor.x + "%", top: cursor.y + "%" }}
        >
          +
        </b>
        <img src={c.map} alt="Tournament island" />
        {spots.map((s) => (
          <b key={s.key} style={{ left: s.x + "%", top: s.y + "%" }}>
            {c.duos
              .find((d) => d.key === s.key)
              ?.players.map((p) => p.name)
              .join(" + ")}
          </b>
        ))}
      </div>
    </section>
  );
}
function App() {
  const [sessions, set] = useState<Record<string, Public & { updated?: any }>>(
    () =>
      Object.fromEntries(
        defaults.map((config, i) => [
          ["q1", "q2", "final"][i],
          { config, games: {}, revision: 0 },
        ]),
      ),
  );
  const [sid, select] = useState("q1"),
    [tab, view] = useState(
      location.pathname === "/drop-map" ? "Map" : "Standings",
    ),
    [search, filter] = useState(""),
    [open, expand] = useState(""),
    [user, identify] = useState({
      uid: demo ? "a".repeat(32) : "",
      name: demo ? "Demo admin" : "",
      admin: demo,
    }),
    [error, fail] = useState("Loading…");
  useEffect(
    () =>
      listen(
        collection(db, "sessions"),
        (snap) =>
          set((prev) => ({
            ...prev,
            ...Object.fromEntries(
              snap.docs
                .filter((d) => d.data().config)
                .map((d) => [d.id, d.data() as Public]),
            ),
          })),
        fail,
      ),
    [],
  );
  useEffect(() => {
    if (!demo)
      return onIdTokenChanged(auth, async (u) => {
        const claims = (await u?.getIdTokenResult())?.claims;
        if (auth.currentUser === u)
          identify({
            uid: u?.uid || "",
            name: String(claims?.epic_display_name || ""),
            admin: claims?.royale_admin === true,
          });
      });
  }, []);
  const data = sessions[sid] || sessions.q1,
    { config: c, games } = data;
  const rows = standings(c, games),
    own = c.duos.find((d) => d.players.some((p) => p.id === user.uid))?.key;
  const [panel, setPanel] = useState(""),
    [visited, visit] = useState(tab === "Map");
  const [qualified, toggle] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.scrollTo(0, 0);
  }, [sid, search, qualified]);
  const line = rows.reduce(
    (n, r, i) => (["Points", "Tie"].includes(r.qual) ? i : n),
    -1,
  );
  const visible = rows.filter(
    (r) =>
      (!qualified || r.qual === "Win" || r.qual === "Points") &&
      r.players.some((p) =>
        p.name.toLowerCase().includes(search.trim().toLowerCase()),
      ),
  );
  const selected = visible.find((r) => r.key === open) ?? visible[0];
  const date = (v: string) =>
    new Date(v + "T12:00:00").toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
  const start = new Date(c.time),
    end = new Date(c.end || "");
  const day = (d: Date) =>
    d.toLocaleDateString("en-US", {
      month: "numeric",
      day: "numeric",
      year: "2-digit",
    });
  const clock = (d: Date, zone?: "short") =>
    d.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: zone,
    });
  const time = Number.isFinite(+start)
    ? day(start) +
      " " +
      (Number.isFinite(+end)
        ? clock(start) + " – " + clock(end, "short")
        : clock(start, "short"))
    : day(new Date(c.date + "T12:00:00")) +
      " · " +
      (c.time === "TBA" ? "Start time TBA" : c.time);
  function row(r: typeof selected, pin = false) {
    return (
      <button
        className={
          "row grid " + (selected === r ? "selected " : "") + (pin ? "pin" : "")
        }
        onClick={() => {
          if (pin) {
            filter("");
            toggle(false);
          }
          expand(r.key);
          if (matchMedia("(max-width:760px),(max-height:500px)").matches)
            setPanel("Duo stats");
        }}
      >
        <b>#{r.rank}</b>
        <div>
          {r.players.map((p, i) => (
            <span dir="auto" key={i} title={p.name}>
              {flag(p.country)}
              {p.name}
            </span>
          ))}{" "}
          <em>
            {pin ? (r.qual ? "You · " : "You") : ""}
            {r.qual}
            {r.tied && r.qual !== "Tie"
              ? r.qual || pin
                ? " · tied"
                : "Tied"
              : ""}
          </em>
        </div>
        <b>{r.points}</b>
        <b>{r.history.length}</b>
        <b>{r.wins}</b>
        <b>{r.elims}</b>
      </button>
    );
  }
  const stats = selected && (
    <>
      <div className="pts">
        {selected.points} <span>PTS</span>
      </div>
      {Object.entries({
        Matches: selected.history.length,
        "Victory Royales": selected.wins,
        "Top 5s": selected.history.filter((h) => h.place <= 5).length,
        "Top 10s": selected.history.filter((h) => h.place <= 10).length,
        "Total Elims": selected.elims,
        "Avg. Elims": selected.avgElims.toFixed(1),
        "Avg. Placement": selected.avgPlace.toFixed(1),
      }).map(([k, v]) => (
        <p key={k}>
          {k}
          <b>{v}</b>
        </p>
      ))}
      {selected.tied && <small>Tied · organizer decision pending</small>}
    </>
  );
  return (
    <main className={tab === "Standings" ? "arena" : "desk"}>
      <header>
        <a href="/">mobileseries.xyz</a>
        <span>Community tournament</span>
        {demo && <small>DEMO</small>}
        <button onClick={() => (user.uid ? signOut(auth) : login())}>
          {user.uid ? user.name : "Epic sign in"}
        </button>
      </header>
      <article>
        <div>
          {time}
          <h1>Mobile Royale</h1>
          <strong>Reload</strong> Duos · Build · Touch only
        </div>
        <div className="region">Europe</div>
      </article>
      <nav>
        {Object.entries(sessions).map(([id, d]) => (
          <button
            className={sid === id && tab === "Standings" ? "active" : ""}
            key={id}
            onClick={() => {
              select(id);
              toggle(false);
              view("Standings");
              expand("");
              filter("");
            }}
          >
            {d.config.title} <small>{date(d.config.date)}</small>
          </button>
        ))}
        {user.admin && <button onClick={() => view("Admin")}>Admin</button>}
      </nav>
      {error && (
        <p role="status" className="notice">
          {error === "Loading…"
            ? "Loading standings…"
            : Object.values(sessions).some((s) => s.revision > 0)
              ? error + " Showing last available data."
              : error}
        </p>
      )}
      {tab === "Admin" && user.admin && (
        <Admin
          key={sid}
          sid={sid}
          data={data}
          actor={user.uid}
          select={select}
        />
      )}
      {visited && (
        <div hidden={tab !== "Map"}>
          <Drops
            key={[sid, own, user.admin, c.map, c.visible].join()}
            sid={sid}
            c={c}
            own={own}
            admin={user.admin}
          />
        </div>
      )}
      {tab === "Standings" && (
        <div className="board">
          <div className="table">
            <div className="find">
              <button
                role="switch"
                aria-checked={qualified}
                onClick={() => toggle(!qualified)}
              >
                Qualified
              </button>
              <label className="search">
                <input
                  placeholder="Player search"
                  value={search}
                  onChange={(e) => filter(e.target.value)}
                />
                <Search />
              </label>
            </div>
            <div className="grid labels">
              <b>Rank</b>
              <b>Duo</b>
              <b>Points</b>
              <b>Matches</b>
              <b>Wins</b>
              <b>Elims</b>
            </div>
            <div ref={list} className="scroll">
              {visible.map((r) => (
                <div key={r.key}>
                  {row(r)}
                  {!qualified && !search && r === rows[line] && (
                    <div className="cut">Provisional points cutoff</div>
                  )}
                </div>
              ))}
              {!error && !visible.length && (
                <section>
                  {rows.length
                    ? "No matching players"
                    : "No games published yet. Standings update automatically."}
                </section>
              )}
            </div>
            {rows
              .filter((r) => r.key === own)
              .map((r) => (
                <div className="pinned" key={r.key}>
                  {row(r, true)}
                </div>
              ))}
          </div>
          <aside>
            <small>
              Last Updated{" "}
              {data.updated?.toDate().toLocaleTimeString("en-US") ?? "—"}
            </small>
            {stats}
          </aside>
        </div>
      )}
      <div className="eventMeta">
        $800 prize pool ·{" "}
        {Object.values(games).filter((g) => g.status === "published").length} /{" "}
        {c.games} games
      </div>
      <div className="actions">
        <button onClick={() => setPanel("Qualification Rules")}>
          Qualification Rules
        </button>
        <button disabled={!selected} onClick={() => setPanel("Profile")}>
          Profile
        </button>
        <button disabled={!selected} onClick={() => setPanel("Match History")}>
          Match History
        </button>
        <button
          onClick={() => {
            visit(true);
            view(tab === "Map" ? "Standings" : "Map");
          }}
        >
          {tab === "Map" ? "Back" : "Drop Map"}
        </button>
      </div>
      {panel && (
        <dialog
          className="gameScreen"
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onClose={() => setPanel("")}
        >
          <button style={{ float: "right" }} onClick={() => setPanel("")}>
            Back
          </button>
          <h2>{panel}</h2>
          {panel === "Qualification Rules" ? (
            <>
              <h3>Event</h3>
              <p>Reload Duos (Build) · Oasis · Europe · Touch only</p>
              <h3>How to qualify</h3>
              {c.winners || c.consistency ? (
                <>
                  <p>
                    {c.games} matches. {c.winners + c.consistency} duos advance
                    to the Grand Final.
                  </p>
                  <p>Win a match and you qualify instantly.</p>
                  <p>
                    The other {c.consistency} spots go to the highest-scoring
                    duos without a win.
                    {c.passDown &&
                      " If a duo wins more than once, its extra spots go to the next duos on points."}
                  </p>
                </>
              ) : (
                <p>
                  {c.games} matches between the qualified duos. The most points
                  wins.
                </p>
              )}
              <h3>Prizes</h3>
              <p>
                {c.prizes.split(" · ").map((v) => (
                  <span key={v} style={{ display: "block" }}>
                    {v}
                  </span>
                ))}
              </p>
              <h3>Scoring</h3>
              <p>
                {c.perElim} points per elimination
                {c.cap === null
                  ? "."
                  : ", up to " +
                    c.cap +
                    " eliminations per match. Extra eliminations only count toward stats."}
              </p>
              <p>
                Tiebreakers:{" "}
                {c.ties
                  .map(
                    (k) =>
                      ({
                        wins: "wins",
                        avgElims: "average eliminations",
                        avgPlace: "average placement",
                        elims: "eliminations",
                      })[k],
                  )
                  .join(", then ")}
                . The organizers decide any ties that remain.
              </p>
              <div className="places">
                {c.placement.map((v, i) => (
                  <b key={i}>
                    #{i + 1} · {v} pts
                  </b>
                ))}
              </div>
            </>
          ) : (
            selected && (
              <>
                <h3>
                  {selected.players
                    .map((p) => flag(p.country) + p.name)
                    .join("  &  ")}
                </h3>
                {panel === "Duo stats" || panel === "Profile" ? (
                  <>
                    <h3>
                      #{selected.rank} · {selected.qual || "Competing"} ·{" "}
                      {c.title}
                    </h3>
                    {stats}
                    <button onClick={() => setPanel("Match History")}>
                      Match History
                    </button>
                  </>
                ) : (
                  <div className="history">
                    <div>
                      <b>Game</b>
                      <b>Place</b>
                      <b>Elims</b>
                      <b>Points</b>
                    </div>
                    {selected.history.map((h) => (
                      <div key={h.game}>
                        <b>{h.game}</b>
                        <b>#{h.place}</b>
                        <b>{h.elims}</b>
                        <b>{h.points}</b>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )
          )}
        </dialog>
      )}
      <footer>
        Community tournament. Not run or endorsed by Epic Games.{" "}
        <a href="/pp">Privacy</a>
      </footer>
    </main>
  );
}
function Privacy() {
  return (
    <main>
      <a href="/">← Mobile Series</a>
      <h2>Privacy policy</h2>
      <p>
        We use Epic sign-in and Google Firebase to authenticate players, manage
        tournaments and store results. Public sessions include registered
        display names, Epic account IDs, scores and match identifiers. Landing
        markers can be public or limited to your duo and organizers. Organizers
        retain replay submissions and change history for review.
      </p>
      <p>
        Firebase stores a sign-in session on this device until sign-out. For
        access, corrections or deletion contact babylionbiz@gmail.com. We
        process deletion requests within 30 days.
      </p>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(
  location.pathname === "/pp" ? <Privacy /> : <App />,
);
