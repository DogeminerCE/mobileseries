import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createHash, timingSafeEqual } from "node:crypto";
import jwt from "jsonwebtoken";
import { initializeApp, deleteApp } from "firebase/app";
import { getAuth, signInWithCustomToken } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { firebaseConfig } from "../src/firebase.js";
import { MissingSession, save } from "../src/store.js";
import { contract } from "../src/royale.js";
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") return res.status(405).end();
  const secret = process.env.ROYALE_INGEST_TOKEN;
  const hash = (s: string) => createHash("sha256").update(s).digest();
  if (
    !secret ||
    !timingSafeEqual(
      hash(req.headers.authorization || ""),
      hash("Bearer " + secret),
    )
  )
    return res.status(401).end();
  const sid = req.query.session;
  if (
    typeof sid !== "string" ||
    !/^[a-z0-9-]{1,40}$/.test(sid) ||
    req.headers["content-type"]?.split(";")[0].trim().toLowerCase() !==
      "application/json"
  )
    return res.status(400).end();
  if (
    Number(req.headers["content-length"]) > 262144 ||
    Buffer.byteLength(JSON.stringify(req.body ?? null)) > 262144
  )
    return res.status(413).end();
  const parsed = contract.safeParse(req.body);
  if (!parsed.success || (!parsed.data.matchId && !parsed.data.fileSha256))
    return res
      .status(422)
      .end(
        parsed.success
          ? "Provide matchId or fileSha256"
          : parsed.error.issues[0].path.join(".") +
              " " +
              parsed.error.issues[0].message,
      );
  const app = initializeApp(firebaseConfig, crypto.randomUUID());
  try {
    const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || "{}");
    const token = jwt.sign(
      {
        iss: sa.client_email,
        sub: sa.client_email,
        aud: "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit",
        uid: "royale-ingest",
        claims: { royale_admin: true },
      },
      sa.private_key,
      { algorithm: "RS256", expiresIn: 300 },
    );
    await signInWithCustomToken(getAuth(app), token);
    const action = await save(getFirestore(app), sid, "ingest", {
      match: parsed.data,
    });
    return res.status(200).json({ action });
  } catch (e) {
    return ingestFailure(res, e);
  } finally {
    await deleteApp(app);
  }
}

export function ingestFailure(res: VercelResponse, e: unknown) {
  if (e instanceof MissingSession)
    return res.status(404).json({ error: e.message });
  if (e instanceof Error && e.message.startsWith("Duplicate"))
    return res.status(409).json({ error: e.message });
  return res
    .status(500)
    .json({ error: "Check session and service configuration" });
}
