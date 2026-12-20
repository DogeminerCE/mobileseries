import { initializeApp } from "firebase/app";
import { getAuth, signInWithCustomToken } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator } from "firebase/firestore";
import { firebaseConfig } from "./firebase";
export const demo =
  import.meta.env.DEV && import.meta.env.VITE_ROY_DEMO === "1";
const app = initializeApp(
  demo ? { projectId: "demo-royale", apiKey: "demo" } : firebaseConfig,
);
export const db = getFirestore(app);
export const auth = getAuth(app);
if (demo)
  connectFirestoreEmulator(db, "127.0.0.1", 8187, {
    mockUserToken: { sub: "demo", royale_admin: true },
  });
export function login() {
  if (/Instagram|Discord|FBAN|FBAV/i.test(navigator.userAgent)) {
    alert("Open this page in Safari or Chrome before signing in with Epic.");
    return;
  }
  const state = crypto.randomUUID();
  sessionStorage.setItem("epic-state", state);
  location.href =
    "https://www.epicgames.com/id/authorize?" +
    new URLSearchParams({
      client_id: "xyza7891WTyGsPLoyAH6ArhFryzcNpKu",
      response_type: "code",
      scope: "basic_profile",
      redirect_uri: location.origin + "/drop-map",
      state,
    });
}
const query = new URLSearchParams(location.search);
if (!demo && location.pathname === "/drop-map" && query.has("code")) {
  history.replaceState({}, "", "/drop-map");
  if (
    !query.get("state") ||
    query.get("state") !== sessionStorage.getItem("epic-state")
  )
    alert(
      "Sign-in expired. Open this page in Safari or Chrome outside Discord or Instagram and try again.",
    );
  else {
    sessionStorage.removeItem("epic-state");
    fetch("/api/epic-auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: query.get("code"),
        redirectUri: location.origin + "/drop-map",
      }),
    })
      .then((r) => r.json())
      .then((r) => signInWithCustomToken(auth, r.token))
      .catch((error) =>
        alert(
          {
            "auth/network-request-failed":
              "You appear to be offline. Reconnect and sign in again.",
            "auth/user-disabled":
              "This account is disabled. Contact the tournament organizer.",
            "auth/invalid-custom-token":
              "The sign-in expired. Start Epic sign-in again.",
            "auth/too-many-requests":
              "Too many attempts. Wait a few minutes before trying again.",
          }[error?.code] ??
            "Epic sign-in failed. Open this page in Safari or Chrome outside Discord or Instagram and retry.",
        ),
      );
  }
}
