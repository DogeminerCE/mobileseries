import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { onIdTokenChanged, signOut } from "firebase/auth";
import {
  onSnapshot,
  collection,
  doc,
  setDoc,
  deleteDoc,
} from "firebase/firestore";
import { Crosshair, Trophy, Search, ChevronDown, Shield } from "lucide-react";
import { db, auth, demo, login } from "./client";
import { defaults, standings, type Config } from "./royale";
import type { Public } from "./store";
import Admin from "./Admin";
import "./index.css";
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
  const [team, choose] = useState(own || c.duos[0]?.key),
    [spots, set] = useState<any[]>([]);
  useEffect(() => {
    if (!c.map) return;
    const ref = collection(db, "sessions", sid, "drops");
    if (c.visible || admin)
      return onSnapshot(ref, (s) =>
        set(s.docs.map((d) => ({ ...d.data(), key: d.id }))),
      );
    if (own)
      return onSnapshot(doc(ref, own), (s) =>
        set(s.exists() ? [{ ...s.data(), key: own }] : []),
      );
  }, [sid, c.map, c.visible, own, admin]);
  if (!c.map)
    return (
      <section>Island announcement pending. Drop marking is closed.</section>
    );
  return (
    <section>
      <h2>Drop map</h2>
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
        onClick={(e) => {
          if (!team || !(admin || own)) return;
          const b = e.currentTarget.getBoundingClientRect();
          setDoc(doc(db, "sessions", sid, "drops", team), {
            x: (100 * (e.clientX - b.left)) / b.width,
            y: (100 * (e.clientY - b.top)) / b.height,
          }).catch(() => alert("Unable to save marker"));
        }}
      >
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
      uid: demo ? "demo" : "",
      name: demo ? "Demo admin" : "",
      admin: demo,
    }),
    [error, fail] = useState("");
  useEffect(
    () =>
      onSnapshot(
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
        () => fail("Live connection unavailable"),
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
  const line = rows.reduce(
    (last, r, i) => (r.qual === "Points" ? i : last),
    -1,
  );
  return (
    <main>
      <header>
        <a href="/">
          ◢ MOBILE <em>SERIES</em>
        </a>
        {demo && <small>DEMO</small>}
        <button onClick={() => (user.uid ? signOut(auth) : login())}>
          {user.uid ? user.name + " · Exit" : "Epic sign in"}
        </button>
      </header>
      <article>
        <small>EUROPE　 /　 TOUCH ONLY　 /　 RELOAD DUOS • BUILD</small>
        <h1>Mobile Royale</h1>
        <strong>
          $800 <span>Prize pool</span>
        </strong>
        　 Dec 27 — Jan 3
      </article>
      <nav>
        {Object.entries(sessions).map(([id, d]) => (
          <button
            className={id === sid ? "active" : ""}
            key={id}
            onClick={() => {
              select(id);
              filter("");
              expand("");
            }}
          >
            {d.config.title}
            <small>{d.config.date}</small>
          </button>
        ))}
      </nav>
      <div className="bar">
        {[
          ["Standings", Trophy],
          ["Map", Crosshair],
          ...(user.admin ? [["Admin", Shield]] : []),
        ].map(([name, Icon]: any) => (
          <button
            key={name}
            className={tab === name ? "current" : ""}
            onClick={() => view(name)}
          >
            <Icon size={16} />
            {name}
          </button>
        ))}
      </div>
      {error}
      {tab === "Admin" && user.admin ? (
        <Admin
          key={sid}
          sid={sid}
          select={select}
          data={data}
          actor={user.uid}
        />
      ) : tab === "Map" ? (
        <Drops
          key={[sid, own, user.admin, c.map, c.visible].join()}
          sid={sid}
          c={c}
          own={own}
          admin={user.admin}
        />
      ) : (
        <>
          <div className="tools">
            <div>
              <h2>Leaderboard</h2>
              <span>
                {
                  Object.values(games).filter((g) => g.status === "published")
                    .length
                }{" "}
                / {c.games} games ·{" "}
                {data.updated
                  ? "Updated " + data.updated.toDate().toLocaleTimeString()
                  : "Awaiting results"}
              </span>
            </div>
            <label>
              <Search size={16} />
              <input
                placeholder="Find a player"
                value={search}
                onChange={(e) => filter(e.target.value)}
              />
            </label>
          </div>
          <details>
            <summary>
              {c.winners
                ? c.winners + " game winners + " + c.consistency + " on points"
                : "Grand final"}{" "}
              · Session rules
            </summary>
            <p>
              Start {c.time} · Prize split {c.prizes} · Repeat win passes down{" "}
              {c.passDown === null ? "TBA" : c.passDown ? "Yes" : "No"}
            </p>
            <p>
              {c.perElim === null
                ? "Scoring TBA"
                : "Points by place " +
                  c.placement.join(", ") +
                  " · " +
                  c.perElim +
                  " per elimination · Cap " +
                  (c.cap ?? "none") +
                  " · Ties " +
                  (c.ties.join(", ") || "TBA")}
            </p>
          </details>
          <div className="grid labels">
            <b>#</b>
            <b>Duo</b>
            <b>Pts</b>
            <b>VR</b>
            <b>GP</b>
            <b>Elims</b>
            <b>Avg #</b>
            <b>Avg K</b>
          </div>
          {rows.map(
            (r, i) =>
              r.players.some((p) =>
                p.name.toLowerCase().includes(search.trim().toLowerCase()),
              ) && (
                <div key={r.key}>
                  <button
                    className={"grid row " + (own === r.key ? "mine" : "")}
                    onClick={() => expand(open === r.key ? "" : r.key)}
                    aria-expanded={open === r.key}
                  >
                    <b>{i + 1}</b>
                    <div>
                      {r.players.map((p, j) => (
                        <strong key={j}>{p.name}</strong>
                      ))}{" "}
                      {r.qual && <em>{r.qual}</em>}
                    </div>
                    <b>{r.points}</b>
                    <b>{r.wins}</b>
                    <b>{r.history.length}</b>
                    <b>{r.elims}</b>
                    <b>{r.avgPlace.toFixed(1)}</b>
                    <b>{r.avgElims.toFixed(1)}</b>
                    <ChevronDown size={14} />
                  </button>
                  {open === r.key && (
                    <section>
                      {r.history.map((h) => (
                        <p key={h.game}>
                          Game {h.game}　 #{h.place}　 {h.elims} elims　{" "}
                          <em>+{h.points} pts</em>
                        </p>
                      ))}
                    </section>
                  )}
                  {!search && i === line && (
                    <div className="cut">
                      Provisional points cutoff · wins qualify separately
                    </div>
                  )}
                </div>
              ),
          )}
          {!rows.length ||
          !rows.some((r) =>
            r.players.some((p) =>
              p.name.toLowerCase().includes(search.trim().toLowerCase()),
            ),
          ) ? (
            <section className="empty">
              <Trophy />
              <h2>
                {rows.length
                  ? "No matching players"
                  : c.perElim === null
                    ? "Scoring pending"
                    : "No games published"}
              </h2>
              Standings update automatically.
            </section>
          ) : null}
        </>
      )}
      <footer>
        Community event. Not run or endorsed by Epic Games.　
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
