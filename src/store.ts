import {
  collection,
  doc,
  runTransaction,
  serverTimestamp,
  type Firestore,
} from "firebase/firestore";
import {
  mergeRecording,
  result,
  settings,
  contract,
  type Games,
  type Config,
  type Match,
} from "./royale.js";
export type Public = { config: Config; games: Games; revision: number };
export async function save(
  db: Firestore,
  sid: string,
  actor: string,
  input: {
    config?: Config;
    match?: Match;
    key?: string;
    voided?: boolean;
    revision?: number;
    order?: number;
    expectedVersion?: number;
    expectedConfig?: Config;
  },
) {
  const ref = doc(db, "sessions", sid);
  const audit = doc(collection(ref, "audit"));
  return runTransaction(db, async (tx) => {
    const old = (await tx.get(ref)).data() as Public | undefined;
    if (input.revision !== undefined && input.revision !== (old?.revision ?? 0))
      throw Error("Session changed. Reload editor.");
    const config = settings.parse(input.config ?? old?.config);
    if (
      input.expectedConfig &&
      JSON.stringify(settings.parse(input.expectedConfig)) !==
        JSON.stringify(config)
    )
      throw Error("Settings changed. Reopen the draft and verify the roster.");
    const games: Games = { ...old?.games };
    let key = input.key || audit.id;
    if (
      input.key &&
      input.expectedVersion !== undefined &&
      games[key]?.version !== input.expectedVersion
    )
      throw Error("This match changed. Reopen it before editing.");
    let action = "Settings";
    if (input.match) {
      let raw = contract.parse(input.match);
      const entries = Object.entries(games);
      const existing = entries.find(
        ([, v]) =>
          v.status !== "void" && raw.matchId && v.matchId === raw.matchId,
      );
      if (!input.key && existing && existing[1].status === "review")
        key = existing[0];
      const privateRef = doc(ref, "private", key);
      const prior = games[key] ? (await tx.get(privateRef)).data() : null;
      let conflicts: string[] = prior?.conflicts ?? [];
      const hashes: string[] = prior?.hashes ?? [];
      if (!input.key && raw.fileSha256) {
        const hashRef = doc(ref, "private", "sha-" + raw.fileSha256);
        const hash = (await tx.get(hashRef)).data();
        if (hash && games[hash.key]?.status !== "void")
          throw Error("Duplicate fileSha256");
        tx.set(hashRef, { key });
        hashes.push(raw.fileSha256);
      }
      if (prior && !input.key) {
        const merge = mergeRecording(prior.raw, raw);
        raw = merge.merged;
        conflicts = [...conflicts, ...merge.conflicts];
      }
      if (prior && input.key) {
        raw.matchId = prior.raw.matchId;
        raw.fileSha256 = prior.raw.fileSha256;
      }
      const game = result(config, games, raw, key, input.voided);
      game.version = (old?.revision ?? 0) + 1;
      const occupied = Object.entries(games)
        .filter(([k, v]) => k !== key && v.status === "published")
        .map(([, v]) => v.order);
      const order =
        input.order ??
        games[key]?.order ??
        Array.from({ length: config.games }, (_, i) => i + 1).find(
          (i) => !occupied.includes(i),
        );
      if (
        game.status === "published" &&
        (!Number.isInteger(order) ||
          order < 1 ||
          order > config.games ||
          occupied.includes(order))
      )
        throw Error("Choose an available game number.");
      if (order) game.order = order;
      games[key] = game;
      action = game.status + " " + key;
      tx.set(privateRef, { raw, hashes, conflicts });
      tx.set(audit, { actor, action, at: serverTimestamp(), raw: input.match });
    } else {
      if (
        Object.values(games).filter((g) => g.status === "published").length >
          config.games ||
        Object.values(games).some(
          (g) =>
            (g.status === "published" && g.order > config.games) ||
            g.scores.some((s) => !config.duos.some((d) => d.key === s.key)),
        )
      )
        throw Error(
          "Keep published games and duo keys or void affected matches first.",
        );
      tx.set(audit, { actor, action, at: serverTimestamp(), config });
    }
    const members = Object.fromEntries(
      config.duos.flatMap((d) =>
        d.players.filter((p) => p.id).map((p) => [p.id, d.key]),
      ),
    );
    tx.set(ref, {
      config,
      games,
      members,
      map: config.map,
      visible: config.visible,
      revision: (old?.revision ?? 0) + 1,
      updated: serverTimestamp(),
    });
    return action;
  });
}
