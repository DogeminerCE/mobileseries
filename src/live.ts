import {
  onSnapshot,
  type Query,
  type DocumentReference,
  type QuerySnapshot,
  type DocumentSnapshot,
} from "firebase/firestore";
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
    function retry() {
      if (closed) return;
      clearTimeout(timer);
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
    timer = setTimeout(() => {
      if (!closed && navigator.onLine) state("Reconnecting…");
    }, 8000);
    window.removeEventListener("offline", offline);
    window.removeEventListener("online", connect);
  };
}
