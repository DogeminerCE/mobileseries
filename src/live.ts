import {
  onSnapshot,
  type Query,
  type DocumentReference,
  type QuerySnapshot,
  type DocumentSnapshot,
  type FirestoreError,
} from "firebase/firestore";
const terminal: Record<string, string> = {
  "permission-denied": "Access denied · sign in again or check admin access.",
  unauthenticated: "Signed out · sign in again.",
  "failed-precondition": "Unable to load this view (database not ready).",
  "invalid-argument": "Unable to load this view.",
};
type State = (message: string) => void;
export function listen(
  ref: Query,
  receive: (s: QuerySnapshot) => void,
  state: State,
): () => void;
export function listen(
  ref: DocumentReference,
  receive: (s: DocumentSnapshot) => void,
  state: State,
): () => void;
export function listen(
  ref: Query | DocumentReference,
  receive: (s: any) => void,
  state: State,
) {
  let closed = false,
    delay = 1000,
    timer: ReturnType<typeof setTimeout>,
    stop = () => {},
    seen = false;
  const offline = () => state("Offline · reconnecting…");
  function connect() {
    clearTimeout(timer);
    stop();
    timer = setTimeout(() => {
      if (!closed && navigator.onLine) state("Reconnecting…");
    }, 8000);
    if (closed) return;
    state(
      !navigator.onLine
        ? "Offline · reconnecting…"
        : seen
          ? "Reconnecting…"
          : "Loading…",
    );
    function next(s: QuerySnapshot | DocumentSnapshot) {
      if (closed) return;
      if (s.metadata.fromCache) {
        if (!navigator.onLine) offline();
        else if (seen) state("Reconnecting…");
        return;
      }
      clearTimeout(timer);
      delay = 1000;
      seen = true;
      state("");
      receive(s);
    }
    function retry(error: FirestoreError) {
      if (closed) return;
      clearTimeout(timer);
      if (terminal[error.code]) {
        console.error(error);
        state(terminal[error.code]);
        return;
      }
      state("Connection interrupted · retrying…");
      timer = setTimeout(connect, delay);
      delay = Math.min(30000, delay * 2);
    }
    const options = { includeMetadataChanges: true };
    stop =
      ref.type === "document"
        ? onSnapshot(ref, options, next, retry)
        : onSnapshot(ref, options, next, retry);
  }
  window.addEventListener("offline", offline);
  window.addEventListener("online", connect);
  connect();
  return () => {
    closed = true;
    clearTimeout(timer);
    stop();
    window.removeEventListener("offline", offline);
    window.removeEventListener("online", connect);
  };
}
