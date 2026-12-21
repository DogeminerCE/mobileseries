import test from "node:test";
import assert from "node:assert/strict";
import {
  contract,
  defaults,
  mergeRecording,
  result,
  standings,
  type Match,
  type Config,
} from "../src/royale";
import handler from "../api/ingest";
import { tournaments, leaderboard, scoring } from "../src/osirion";
const c: Config = {
  ...defaults[0],
  ties: ["wins"],
  placement: [10, 4],
  perElim: 2,
  cap: 3,
  winners: 2,
  consistency: 0,
  passDown: false,
  duos: ["a", "b"].map((key) => ({
    key,
    players: [1, 2].map((i) => ({ name: key + i, id: (key + i).repeat(16) })),
  })),
};
const m: Match = {
  schemaVersion: 1,
  source: "replay",
  matchId: "a",
  fileSha256: "a".repeat(64),
  startedAt: null,
  durationMs: null,
  gameVersion: null,
  playlist: null,
  complete: true,
  warnings: [],
  teams: c.duos.map((d, i) => ({
    placement: i + 1,
    teamIndex: i,
    players: d.players.map((p) => ({
      epicAccountId: p.id,
      displayName: null,
      isBot: false,
      eliminations: i * 4,
    })),
  })),
};
const a = result(c, {}, m, "a");
test("cap, ordered ties, pass-down and rescore", () => {
  const g = { a, b: a };
  const rows = standings(c, g);
  assert.deepEqual(
    rows.map((r) => [r.points, r.qual]),
    [
      [20, "Win"],
      [20, ""],
    ],
  );
  assert.equal(standings({ ...c, passDown: true }, g)[1].qual, "Points");
  assert.equal(standings({ ...c, ties: ["elims", "wins"] }, g)[0].key, "b");
  assert.equal(standings({ ...c, cap: null }, g)[0].points, 40);
});
test("duplicate identifiers, correction and void", () => {
  assert.throws(() => result(c, { a }, m, "b"), /matchId/);
  assert.throws(
    () => result(c, { a }, { ...m, matchId: null }, "b"),
    /fileSha/,
  );
  assert.equal(result(c, { a }, m, "a").status, "published");
  assert.deepEqual(standings(c, { a: result(c, { a }, m, "a", true) }), []);
});
test("anonymous IDs, missing fields, stale rows, conflicts and ambiguous names", () => {
  assert.equal(a.status, "published");
  const copy = structuredClone(m);
  copy.teams[0].players[0].eliminations = null;
  assert.equal(result(c, {}, copy, "a").status, "review");
  copy.teams[1].players[0].eliminations = 7;
  const { merged, conflicts } = mergeRecording(copy, m);
  assert.equal(merged.teams[0].players[0].eliminations, 0);
  assert.equal(conflicts.length, 1);
  assert.equal(result(c, {}, merged, "a").status, "review");
  const p = copy.teams[0].players[0];
  p.epicAccountId = null;
  p.displayName = " A1 ";
  p.eliminations = 0;
  assert.equal(result(c, {}, copy, "a").status, "published");
  const ambiguous = structuredClone(c);
  ambiguous.duos[1].players[0].name = "a1";
  assert.equal(result(ambiguous, {}, copy, "a").status, "review");
  copy.teams.push(copy.teams[0]);
  assert.equal(result(c, {}, copy, "a").status, "review");
  assert.throws(() => contract.parse({ ...copy, extra: 0 }));
});
test("ingest rejects unauthorized, oversized, malformed", async () => {
  process.env.ROYALE_INGEST_TOKEN = "dummy";
  const res: any = {
    status(n) {
      this.code = n;
      return this;
    },
    end() {},
  };
  const req: any = {
    method: "POST",
    query: { session: "q1" },
    headers: { "content-type": "Application/JSON; charset=UTF-8" },
    body: {},
  };
  await handler(req, res);
  assert.equal(res.code, 401);
  req.headers.authorization = "Bearer dummy";
  await handler(req, res);
  assert.equal(res.code, 422);
  req.headers["content-length"] = "300000";
  await handler(req, res);
  assert.equal(res.code, 413);
});
test("Osirion tournament, main scoring and encoded leaderboard", async (t) => {
  const urls = [];
  t.mock.method(globalThis, "fetch", async (u) => {
    urls.push(u);
    return Response.json({ tournaments: [1] });
  });
  assert.deepEqual(await tournaments(), [1]);
  assert.deepEqual(
    scoring({ scoreLocations: [{ isMain: true, scoringRules: [2] }] }),
    [2],
  );
  await leaderboard("a&b", "window");
  assert.match(urls[1], /a%26b/);
});
import { assignPair, rosterPaste, templates } from "../src/royale";
import oauth from "../api/epic-auth";
import { readFileSync } from "node:fs";
test("Cash Cup steps, stats beyond cap, game count and available templates", () => {
  const d = defaults[0];
  assert.deepEqual(
    defaults.map((c) => c.games),
    [5, 5, 6],
  );
  assert.deepEqual(d.ties, ["wins", "avgElims", "avgPlace"]);
  assert.deepEqual(
    d.placement.map((n, i) => n - (d.placement[i + 1] ?? 0)),
    [10, 5, 5, 5, 5, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3],
  );
  assert.equal(d.cap, 10);
  assert.equal(d.perElim, 2);
  assert.ok(templates.every((t) => t.points.perElim !== null));
  const r = standings(
    { ...d, duos: c.duos },
    { a: { ...a, scores: [{ key: "a", place: 1, elims: 12 }] } },
  )[0];
  assert.deepEqual([r.points, r.elims, r.avgElims], [80, 12, 12]);
});
test("entire boundary tie, average stats, win order and void replacement", () => {
  const tied = standings({ ...c, winners: 0, consistency: 1, ties: [] }, { a });
  assert.deepEqual(
    tied.map((r) => [r.rank, r.qual]),
    [
      [1, "Tie"],
      [1, "Tie"],
    ],
  );
  const b = {
    ...a,
    order: 1,
    scores: [
      { key: "b", place: 1, elims: 0 },
      { key: "a", place: 2, elims: 0 },
    ],
  };
  const rows = standings(
    { ...c, winners: 1, ties: defaults[0].ties, perElim: 0 },
    { a: { ...a, order: 2 }, b },
  );
  assert.equal(rows[0].key, "b");
  assert.equal(rows[0].qual, "Win");
  assert.deepEqual(
    rows[0].history.map((h) => h.game),
    [1, 2],
  );
  assert.equal(rows[0].avgElims, 4);
  assert.equal(rows[0].avgPlace, 1.5);
  assert.equal(
    result(c, { a: { ...a, status: "void" } }, m, "b").status,
    "published",
  );
});
test("spreadsheet import and reversed identity assignment", () => {
  assert.equal(rosterPaste("A\tB\nC\tD").length, 2);
  const pair = structuredClone(m.teams[0].players);
  pair[0].eliminations = 7;
  assert.equal(assignPair([...pair].reverse(), pair)[0].eliminations, 7);
});
test("messy replays stay in review with bounded warnings and player counts", () => {
  const messy = structuredClone(m);
  messy.teams[0].players = Array(21).fill(m.teams[0].players[0]);
  messy.warnings = Array(120).fill({ code: "a", message: "b" });
  assert.equal(result(c, {}, contract.parse(messy), "x").status, "review");
  assert.throws(() =>
    contract.parse({ ...messy, warnings: Array(501).fill(messy.warnings[0]) }),
  );
  for (const file of process.env.ROY_SAMPLES?.split(":") ?? []) {
    const sample = contract.parse(JSON.parse(readFileSync(file, "utf8")));
    assert.equal(result(c, {}, sample, "x").status, "review");
    console.log("review", file);
  }
});
test("OAuth rejects malformed bodies and unlisted callbacks before exchange", async () => {
  process.env.EPIC_REDIRECT_URIS =
    "https://www.example.com/drop-map,https://preview.example.com/drop-map";
  const res: any = {
    status(n) {
      this.code = n;
      return this;
    },
    json() {},
  };
  for (const body of [
    null,
    { code: 1, redirectUri: "https://www.example.com/drop-map" },
    { code: "a", redirectUri: "https://evil.example.com/drop-map" },
  ]) {
    await oauth({ method: "POST", body } as any, res);
    assert.equal(res.code, 400);
  }
});
import { eligibility, matchedDuo, numericDraft, settings } from "../src/royale";
import { isAdminId } from "../api/epic-auth";
test("eligibility checks prior qualifiers by ID then normalized name", () => {
  const prior = [{ config: c, games: { a } }],
    next = structuredClone(c);
  next.duos[0].players[0].name = "Renamed";
  next.duos[0].players[1] = { id: null, name: " Ａ2 " };
  assert.match(eligibility("q2", next, prior), /Renamed,  Ａ2/);
  assert.match(eligibility("final", next, prior), /b1, b2/);
  assert.equal(eligibility("q1", next, prior), "");
});
test("review and scoring agree on normalized, ambiguous and duplicate players", () => {
  const copy = structuredClone(m),
    pair = copy.teams[0].players;
  pair[0].displayName = " Ａ1 ";
  pair[0].epicAccountId = null;
  assert.ok(matchedDuo(c, pair));
  assert.equal(result(c, {}, copy, "x").status, "published");
  const ambiguous = structuredClone(c);
  ambiguous.duos[1].players[0].name = "a1";
  assert.ok(!matchedDuo(ambiguous, pair));
  assert.equal(result(ambiguous, {}, copy, "x").status, "review");
  assert.ok(!matchedDuo(c, [pair[1], pair[1]]));
  assert.throws(() => assignPair([...pair, pair[0]], pair), /extra players/);
});
test("supplementary metadata and warnings are retained", () => {
  const { merged } = mergeRecording(
    { ...m, warnings: [{ code: "1", message: "first" }] },
    {
      ...m,
      playlist: "duos",
      durationMs: 1,
      gameVersion: "v",
      startedAt: "2026-12-01T00:00:00Z",
      warnings: [{ code: "2", message: "next" }],
    },
  );
  assert.deepEqual(
    merged.warnings.map((w) => w.code),
    ["1", "2"],
  );
  assert.deepEqual(
    [merged.playlist, merged.durationMs, merged.gameVersion, merged.startedAt],
    ["duos", 1, "v", "2026-12-01T00:00:00Z"],
  );
});
test("blank scoring fields do not become zero", () => {
  for (const field of ["perElim", "games", "cap", "consistency", "winners"])
    assert.throws(() => settings.parse({ ...c, [field]: numericDraft("") }));
  assert.throws(() => settings.parse({ ...c, placement: [numericDraft("")] }));
  assert.equal(numericDraft("0"), 0);
});
test("admin IDs match whole trimmed case insensitive values", () => {
  assert.ok(isAdminId("AbC", "def, ABC "));
  assert.ok(!isAdminId("ab", "abc"));
  assert.ok(!isAdminId("", ""));
});
import { ingestFailure } from "../api/ingest";
import { MissingSession } from "../src/store";
test("missing session returns non-retryable JSON", () => {
  const res: any = {
    status(code) {
      this.code = code;
      return this;
    },
    json(value) {
      this.body = value;
    },
  };
  ingestFailure(res, new MissingSession("Session has not been set up"));
  assert.equal(res.code, 404);
  assert.deepEqual(res.body, { error: "Session has not been set up" });
});
test("optional roster countries survive config validation and paste", () => {
  assert.equal(settings.parse(c).duos[0].players[0].country, undefined);
  const duos = rosterPaste("A\tB\t\t\tgb\tJP");
  assert.deepEqual(
    settings.parse({ ...c, duos }).duos[0].players.map((p) => p.country),
    ["GB", "JP"],
  );
  duos[0].players[0].country = "USA";
  assert.throws(() => settings.parse({ ...c, duos }));
});

test("ten duos advance from a qualifier even when one duo wins every match", () => {
  const q = settings.parse({
    ...defaults[0],
    duos: Array.from({ length: 20 }, (_, i) => ({
      key: "q" + i,
      players: [0, 1].map((j) => ({ name: `p${i}-${j}`, id: null })),
    })),
  });
  const scores = q.duos.map((d, i) => ({ key: d.key, place: i + 1, elims: 0 }));
  const games = Object.fromEntries(
    [1, 2, 3, 4, 5].map((order) => [
      "g" + order,
      { ...a, order, matchId: "g" + order, scores },
    ]),
  );
  const rows = standings(q, games as Parameters<typeof standings>[1]);
  assert.equal(rows.filter((r) => r.qual === "Win").length, 1);
  assert.equal(rows.filter((r) => r.qual === "Points").length, 9);
});
