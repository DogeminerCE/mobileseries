if (process.env.ROY_RULES)
  await fetch("http://127.0.0.1:8187/", {
    signal: AbortSignal.timeout(1500),
  }).catch(() => {
    throw Error("Firestore emulator unavailable. Run bash scripts/emulator.sh");
  });
import test from "node:test";
import assert from "node:assert/strict";
import { initializeApp, deleteApp } from "firebase/app";
import {
  getFirestore,
  connectFirestoreEmulator,
  setDoc,
  doc,
  getDoc,
} from "firebase/firestore";
test("local rules", { skip: !process.env.ROY_RULES }, async () => {
  const apps = [];
  function client(sub?: string, claims = {}) {
    const app = initializeApp(
      { projectId: "demo-royale" },
      crypto.randomUUID(),
    );
    apps.push(app);
    const db = getFirestore(app);
    connectFirestoreEmulator(
      db,
      "127.0.0.1",
      8187,
      sub ? { mockUserToken: { sub, ...claims } } : {},
    );
    return db;
  }
  try {
    const anon = client(),
      fake = client("fake", { name: "babylion122" }),
      member = client("member"),
      admin = client("admin", { royale_admin: true });
    const old = () =>
      setDoc(doc(fake, "dropSpots/test"), {
        epicAccountId: "other",
        playerName: "any",
        region: "EU",
        mapSession: "test",
        x: 1,
        y: 1,
        color: "red",
        path: [1, 2, 3],
      });
    if (process.env.ROY_RULES === "old") {
      await old();
      return;
    }
    await assert.rejects(old());
    const session = "sessions/rules",
      drop = session + "/drops/a";
    const data = { map: "/test.png", visible: false, members: { member: "a" } };
    await setDoc(doc(admin, session), data);
    for (const db of [anon, fake, member]) {
      await getDoc(doc(db, session));
      await assert.rejects(setDoc(doc(db, session), data));
      await assert.rejects(
        setDoc(doc(db, session + "/drops/b"), { x: 1, y: 2 }),
      );
    }
    await setDoc(doc(member, drop), { x: 1, y: 2 });
    await assert.rejects(getDoc(doc(fake, drop)));
    await assert.rejects(setDoc(doc(member, drop), { x: 101, y: 1 }));
    await setDoc(doc(admin, drop), { x: 5, y: 5 });
    await setDoc(doc(admin, session), { ...data, visible: true });
    await getDoc(doc(anon, drop));
    await setDoc(doc(admin, session), { ...data, map: "" });
    await assert.rejects(getDoc(doc(member, drop)));
  } finally {
    await Promise.all(apps.map(deleteApp));
  }
});
import { save } from "../src/store";
import { defaults } from "../src/royale";
test(
  "attach multiple recordings then lock published match",
  { skip: process.env.ROY_RULES !== "new" },
  async () => {
    const app = initializeApp(
      { projectId: "demo-royale" },
      crypto.randomUUID(),
    );
    const db = getFirestore(app);
    connectFirestoreEmulator(db, "127.0.0.1", 8187, {
      mockUserToken: { sub: "admin", royale_admin: true },
    });
    try {
      const id = crypto.randomUUID(),
        players = ["A", "B"].map((name) => ({ name, id: null }));
      await save(db, id, "admin", {
        config: { ...defaults[0], duos: [{ key: "a", players }] },
      });
      const match: any = {
        schemaVersion: 1,
        source: "replay",
        matchId: "same",
        fileSha256: "a".repeat(64),
        startedAt: null,
        durationMs: null,
        gameVersion: null,
        playlist: null,
        complete: false,
        warnings: [],
        teams: [
          {
            teamIndex: 0,
            placement: 1,
            players: players.map((p) => ({
              displayName: p.name,
              epicAccountId: null,
              isBot: false,
              eliminations: null,
            })),
          },
        ],
      };
      const action = await save(db, id, "ingest", { match });
      const key = action.split(" ")[1];
      await assert.rejects(save(db, id, "ingest", { match }), /Duplicate/);
      match.fileSha256 = "b".repeat(64);
      match.complete = true;
      match.teams[0].players.forEach((p) => (p.eliminations = 1));
      assert.equal(await save(db, id, "ingest", { match }), action);
      assert.equal(
        (await getDoc(doc(db, "sessions", id, "private", key))).data().hashes
          .length,
        2,
      );
      assert.equal(
        await save(db, id, "admin", { key, match }),
        "published " + key,
      );
      match.fileSha256 = "c".repeat(64);
      await assert.rejects(save(db, id, "ingest", { match }), /Duplicate/);
      await save(db, id, "admin", { key, match, voided: true });
      match.fileSha256 = "a".repeat(64);
      const retry = await save(db, id, "admin", {
        match,
        order: 2,
        expectedConfig: { ...defaults[0], duos: [{ key: "a", players }] },
      });
      assert.ok(retry.startsWith("published"));
      await assert.rejects(
        save(db, id, "admin", {
          match,
          key: retry.split(" ")[1],
          expectedVersion: 1,
        }),
        /changed/,
      );
      await assert.rejects(
        save(db, id, "admin", {
          match: { ...match, fileSha256: null, matchId: "new" },
          order: 2,
        }),
        /available/,
      );
    } finally {
      await deleteApp(app);
    }
  },
);
