import { z } from "zod";
const count = z.int().min(0).max(10000),
  str = z.string().trim().min(1).max(128);
const id = z
  .string()
  .regex(/^[a-f0-9]{32}$/i)
  .toLowerCase()
  .nullable();
const player = z.strictObject({
  epicAccountId: id,
  displayName: str.nullable(),
  eliminations: count.nullable(),
  isBot: z.boolean(),
});
export const contract = z.strictObject({
  schemaVersion: z.literal(1),
  source: z.enum(["manual", "replay"]),
  matchId: str.nullable(),
  fileSha256: z
    .string()
    .regex(/^[a-f0-9]{64}$/i)
    .toLowerCase()
    .nullable(),
  startedAt: z.iso.datetime({ offset: true }).nullable(),
  durationMs: z.int().nonnegative().nullable(),
  gameVersion: str.nullable(),
  playlist: str.nullable(),
  complete: z.boolean(),
  teams: z
    .array(
      z.strictObject({
        teamIndex: count,
        placement: z.int().min(1).max(100).nullable(),
        players: z.array(player).max(100),
      }),
    )
    .max(100),
  warnings: z
    .array(z.strictObject({ code: str, message: z.string().max(1000) }))
    .max(500),
});
export type Match = z.infer<typeof contract>;
const duo = z.strictObject({
  key: z.string().regex(/^[a-zA-Z0-9-]{1,40}$/),
  players: z
    .array(
      z.strictObject({
        name: str,
        id,
        country: z
          .string()
          .trim()
          .regex(/^[a-z]{2}$/i)
          .toUpperCase()
          .optional(),
      }),
    )
    .length(2),
});
export const settings = z
  .strictObject({
    title: str,
    date: str,
    time: str,
    end: z.string().trim().max(128).optional(),
    prizes: str,
    map: z.union([
      z.literal(""),
      z.string().regex(/^\/[\w-]+(?:\/[\w-]+)*\.(webp|png|jpg)$/),
    ]),
    visible: z.boolean(),
    games: count.min(1).max(20),
    placement: z.array(count).max(100),
    perElim: count.nullable(),
    cap: count.nullable(),
    ties: z.array(z.enum(["wins", "avgElims", "avgPlace", "elims"])),
    winners: count,
    consistency: count,
    passDown: z.boolean().nullable(),
    duos: z.array(duo).max(100),
  })
  .refine((c) => {
    const ids = c.duos
      .flatMap((d) => d.players.map((p) => p.id))
      .filter(Boolean);
    return (
      new Set(ids).size === ids.length &&
      new Set(c.duos.map((d) => d.key)).size === c.duos.length
    );
  }, "Duplicate duo key or account");
export type Config = z.infer<typeof settings>;
const places = [60, 50, 45, 40, 35, 30, 27, 24, 21, 18, 15, 12, 9, 6, 3];
export const defaults = ["2026-12-27", "2027-01-02", "2027-01-03"].map(
  (date, i) =>
    settings.parse({
      title: ["Qualifier 1", "Qualifier 2", "Grand Final"][i],
      date,
      time: i === 2 ? "2027-01-03T10:30:00-05:00" : "TBA",
      end: i === 2 ? "2027-01-03T14:00:00-05:00" : "",
      prizes:
        "1st $300 · 2nd $200 · 3rd $100 · 4th–8th $40 each · Per duo, paid out in the Grand Final",
      games: i === 2 ? 6 : 5,
      placement: places,
      perElim: 2,
      cap: 10,
      ties: ["wins", "avgElims", "avgPlace"],
      winners: i === 2 ? 0 : 5,
      consistency: i === 2 ? 0 : 5,
      passDown: true,
      duos: [],
      map: "",
      visible: false,
    }),
);
export const source =
  "https://fnapi.osirion.gg/v1/tournaments?includeHistoricData=true&region=EU";
export const templates = [
  [
    "Duos Reload Cash Cup (Build)",
    2,
    places,
    10,
    "S44_ReloadDuosCashCup_Event1Round1_EU",
    12,
  ],
  [
    "Reload Elite Series 4 Final · Build",
    3,
    places,
    null,
    "S41_ReloadEliteSeries4Final_EU",
    8,
  ],
  [
    "FNCS Reload Q1 Final · Build",
    5,
    places,
    null,
    "S44_FNCSReloadQualifier1_Final_EU",
    8,
  ],
  [
    "Zero Build Reload R2",
    3,
    places,
    null,
    "S44_ReloadZBDuosCashCup_Event1Round2_EU",
    6,
  ],
  [
    "Reload Victory Cup R2",
    0,
    [100],
    null,
    "S39_ReloadCashVictoryCup_Event1Round2_EU",
    3,
  ],
].map(([label, perElim, placement, cap, window, games]) => ({
  label: String(label),
  source,
  date: "2026-12-20",
  window,
  games,
  points: { perElim, placement, cap },
}));
export type Game = {
  order?: number;
  version?: number;
  matchId: string | null;
  fileSha256: string | null;
  status: "review" | "published" | "void";
  scores: { key: string; place: number; elims: number }[];
};
export type Games = Record<string, Game>;
const norm = (s: string) =>
  s.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
export function result(
  c: Config,
  g: Games,
  m: Match,
  key: string,
  voided = false,
  report?: (issues: string[]) => void,
): Game {
  for (const field of ["matchId", "fileSha256"] as const)
    if (
      m[field] &&
      Object.entries(g).some(
        ([k, v]) => k !== key && v.status !== "void" && v[field] === m[field],
      )
    )
      throw Error("Duplicate " + field);
  const roster = c.duos.flatMap((d) =>
    d.players.map((p) => ({ ...p, key: d.key })),
  );
  const used = new Set(),
    indices = new Set(),
    places = new Set();
  const issues: string[] = [];
  if (!m.complete)
    issues.push("Recording is incomplete. Verify the match before publishing.");
  let ok = m.complete && m.teams.length > 0;
  const scores = m.teams.map((t) => {
    const pair = t.players.map((p) => {
      const r = matchPlayer(roster, p);
      if (!r || used.has(r) || p.isBot || p.eliminations === null) {
        ok = false;
        issues.push(
          "Team " +
            t.teamIndex +
            " · " +
            (p.displayName || p.epicAccountId || "Anonymous") +
            " · " +
            (!r
              ? "unmatched"
              : used.has(r)
                ? "duplicate"
                : p.isBot
                  ? "bot"
                  : "missing eliminations"),
        );
      }
      used.add(r);
      return r?.key;
    });
    if (
      pair.length !== 2 ||
      pair[0] !== pair[1] ||
      !t.placement ||
      places.has(t.placement) ||
      indices.has(t.teamIndex)
    ) {
      issues.push(
        "Team " + t.teamIndex + " · check duo, team index and placement",
      );
      ok = false;
    }
    places.add(t.placement);
    indices.add(t.teamIndex);
    return {
      key: pair[0] || "",
      place: t.placement || 0,
      elims: t.players.reduce((a, p) => a + (p.eliminations ?? NaN), 0),
    };
  });
  if (
    !places.has(1) ||
    Math.max(...Array.from(places as Set<number>)) !== m.teams.length ||
    Object.entries(g).filter(([k, v]) => k !== key && v.status === "published")
      .length >= c.games
  ) {
    issues.push("Check placement sequence and session match limit");
    ok = false;
  }
  report?.(issues);
  return {
    matchId: m.matchId,
    fileSha256: m.fileSha256,
    status: voided ? "void" : ok ? "published" : "review",
    scores: ok && !voided ? scores : [],
  };
}
export function standings(c: Config, g: Games) {
  if (c.perElim === null) return [];
  const games = Object.values(g)
    .filter((v) => v.status === "published")
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const rows = c.duos
    .map((d) => {
      const history = games.flatMap((v, i) =>
        v.scores
          .filter((s) => s.key === d.key)
          .map((s) => ({
            ...s,
            game: v.order ?? i + 1,
            points:
              (c.placement[s.place - 1] ?? 0) +
              Math.min(s.elims, c.cap ?? Infinity) * c.perElim!,
          })),
      );
      const n = history.length,
        elims = history.reduce((a, b) => a + b.elims, 0);
      return {
        ...d,
        history,
        points: history.reduce((a, b) => a + b.points, 0),
        wins: history.filter((h) => h.place === 1).length,
        elims,
        avgElims: elims / n,
        avgPlace: history.reduce((a, b) => a + b.place, 0) / n,
        qual: "",
        tied: false,
        rank: 0,
      };
    })
    .filter((r) => r.history.length);
  const compare = (a: (typeof rows)[number], b: typeof a) =>
    b.points - a.points ||
    c.ties.reduce(
      (v, k) => v || (k === "avgPlace" ? a[k] - b[k] : b[k] - a[k]),
      0,
    );
  rows.sort(compare);
  const wins = games
    .flatMap((v) => v.scores.filter((s) => s.place === 1).map((s) => s.key))
    .slice(0, c.winners);
  const spots =
    c.consistency + (c.passDown ? wins.length - new Set(wins).size : 0);
  const rest = rows.filter((r) => !wins.includes(r.key));
  for (const r of rows) {
    r.rank = rows.findIndex((other) => !compare(other, r)) + 1;
    r.tied = rows.some((other) => other !== r && !compare(other, r));
    r.qual = wins.includes(r.key)
      ? "Win"
      : spots > 0 &&
          rest[spots] &&
          !compare(rest[spots - 1], rest[spots]) &&
          !compare(r, rest[spots])
        ? "Tie"
        : rest.indexOf(r) < spots
          ? "Points"
          : "";
  }
  return rows;
}
export function mergeRecording(first: Match, next: Match) {
  const merged = structuredClone(first);
  merged.warnings.push(...next.warnings);
  merged.startedAt ??= next.startedAt;
  merged.durationMs ??= next.durationMs;
  merged.gameVersion ??= next.gameVersion;
  merged.playlist ??= next.playlist;
  const conflicts: string[] = [];
  for (const team of next.teams) {
    const target = merged.teams.find((t) => t.teamIndex === team.teamIndex);
    if (!target) {
      merged.teams.push(team);
      continue;
    }
    if (target.placement === null) target.placement = team.placement;
    else if (team.placement !== null && target.placement !== team.placement)
      conflicts.push(
        "Team " +
          team.teamIndex +
          " placement " +
          target.placement +
          " vs " +
          team.placement,
      );
    for (const p of team.players) {
      const person =
        target.players.find(
          (a) => p.epicAccountId && a.epicAccountId === p.epicAccountId,
        ) ||
        target.players.find(
          (a) =>
            p.displayName &&
            a.displayName &&
            norm(p.displayName) === norm(a.displayName) &&
            (!p.epicAccountId || !a.epicAccountId),
        );
      if (!person) {
        if (target.players.length < 2) target.players.push(p);
        else
          conflicts.push(
            "Extra player on team " +
              team.teamIndex +
              " " +
              (p.displayName || p.epicAccountId || "anonymous"),
          );
        continue;
      }
      for (const k of [
        "displayName",
        "epicAccountId",
        "eliminations",
        "isBot",
      ] as const) {
        if (person[k] === null) Object.assign(person, { [k]: p[k] });
        else if (p[k] !== null && person[k] !== p[k])
          conflicts.push(
            "Team " +
              team.teamIndex +
              " " +
              (person.displayName || person.epicAccountId) +
              " " +
              k +
              " " +
              person[k] +
              " vs " +
              p[k],
          );
      }
    }
  }
  merged.complete = false;
  return { merged, conflicts };
}
type Players = Match["teams"][number]["players"];
export function assignPair(old: Players, pair: Players) {
  if (old.length > 2)
    throw Error("Resolve extra players before assigning a duo.");
  const used = new Set<number>();
  const indices = pair.map((p) =>
    old.findIndex(
      (o) => p.epicAccountId && o.epicAccountId === p.epicAccountId,
    ),
  );
  for (const i of indices) if (i >= 0) used.add(i);
  pair.forEach((p, i) => {
    if (indices[i] >= 0) return;
    const matches = old.flatMap((o, j) =>
      !used.has(j) &&
      p.displayName &&
      o.displayName &&
      norm(p.displayName) === norm(o.displayName)
        ? [j]
        : [],
    );
    if (matches.length === 1) {
      indices[i] = matches[0];
      used.add(matches[0]);
    }
  });
  return pair.map((p, i) => {
    const j =
      indices[i] >= 0 ? indices[i] : old.findIndex((_, k) => !used.has(k));
    used.add(j);
    return { ...p, eliminations: old[j]?.eliminations ?? null };
  });
}
export function rosterPaste(text: string) {
  return text
    .trimEnd()
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [a, b, x, y, ca, cb] = line.split("\t").map((v) => v.trim());
      if (!a || !b)
        throw Error("Each row needs two tab-separated player names.");
      return {
        key: crypto.randomUUID(),
        players: [
          { name: a, id: x || null, ...(ca && { country: ca }) },
          { name: b, id: y || null, ...(cb && { country: cb }) },
        ],
      };
    });
}
export function matchPlayer<T extends { id?: string | null; name: string }>(
  roster: T[],
  p: { epicAccountId?: string | null; displayName?: string | null },
) {
  const exact = p.epicAccountId && roster.find((r) => r.id === p.epicAccountId);
  if (exact) return exact;
  const names = roster.filter(
    (r) => p.displayName && norm(r.name) === norm(p.displayName),
  );
  return names.length === 1 && (!p.epicAccountId || !names[0].id)
    ? names[0]
    : null;
}
export function matchedDuo(c: Config, players: Players) {
  const roster = c.duos.flatMap((d) =>
    d.players.map((p) => ({ ...p, key: d.key })),
  );
  const [a, b] = players.map((p) => matchPlayer(roster, p));
  return (
    players.length === 2 &&
    !players.some((p) => p.isBot) &&
    !!a &&
    !!b &&
    a !== b &&
    a.key === b.key
  );
}
export function eligibility(
  sid: string,
  c: Config,
  prior: { config: Config; games: Games }[],
) {
  if (sid !== "q2" && sid !== "final") return "";
  const eligible = prior.flatMap((s) =>
    standings(s.config, s.games)
      .filter((r) => r.qual === "Win" || r.qual === "Points")
      .flatMap((r) => r.players),
  );
  const flagged = c.duos
    .flatMap((d) => d.players)
    .filter((p) => {
      const found = eligible.some((r) =>
        p.id && r.id ? p.id === r.id : norm(p.name) === norm(r.name),
      );
      return sid === "q2" ? found : !found;
    });
  return flagged.length
    ? (sid === "q2"
        ? "Already qualified in Q1: "
        : "No confirmed qualification for the Final: ") +
        flagged.map((p) => p.name).join(", ")
    : "";
}
export function numericDraft(value: string) {
  return value.trim() === "" ? NaN : Number(value);
}
