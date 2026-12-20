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
    headers: { "content-type": "application/json" },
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
