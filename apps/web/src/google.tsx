/**
 * "Continue with Google" via Google Identity Services. Shown only when the store has a
 * Google client ID (Studio → Users). Google returns a signed ID token, which the server checks.
 */
import { useEffect, useRef, useState } from "react";
import { type User, api, send } from "./lib";

type Gsi = {
  accounts: {
    id: {
      initialize: (o: Record<string, unknown>) => void;
      renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
    };
  };
};
declare global {
  interface Window {
    google?: Gsi;
  }
}

let options: Promise<string> | null = null;
const clientId = () =>
  (options ??= api<{ googleClientId: string }>("/auth/options")
    .then((o) => o.googleClientId || "")
    .catch(() => ""));

let script: Promise<Gsi> | null = null;
const loadGsi = () =>
  (script ??= new Promise<Gsi>((resolve, reject) => {
    if (window.google?.accounts?.id) return resolve(window.google);
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => (window.google ? resolve(window.google) : reject(Error("Google sign-in did not load.")));
    s.onerror = () => {
      script = null;
      reject(Error("Google sign-in could not be loaded. Check your connection."));
    };
    document.head.appendChild(s);
  }));

/** The callback Google calls; each mounted button points it at its own handler. */
let handler: (credential: string) => void = () => {};

export function GoogleButton({
  onSignedIn,
  onError,
  divider = "or",
}: {
  onSignedIn: (u: User) => void;
  onError: (message: string) => void;
  divider?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [id, setId] = useState("");
  // Latest callbacks, so a parent re-render doesn't set Google up again.
  const done = useRef({ onSignedIn, onError });
  done.current = { onSignedIn, onError };
  useEffect(() => {
    let live = true;
    void clientId().then((c) => live && setId(c));
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (!id || !box.current) return;
    const el = box.current;
    handler = (credential) =>
      api<User>("/auth/google", send("POST", { credential }))
        .then((u) => done.current.onSignedIn(u))
        .catch((e) => done.current.onError((e as Error).message));
    loadGsi()
      .then((g) => {
        g.accounts.id.initialize({
          client_id: id,
          callback: (r: { credential: string }) => handler(r.credential),
          ux_mode: "popup",
          context: "signin",
        });
        g.accounts.id.renderButton(el, {
          theme: "outline",
          size: "large",
          text: "continue_with",
          shape: "pill",
          width: Math.min(el.clientWidth || 320, 400),
        });
      })
      .catch((e) => done.current.onError((e as Error).message));
  }, [id]);
  if (!id) return null;
  return (
    <div className="google-signin">
      <div ref={box} className="google-signin-button" />
      <p className="google-signin-or" aria-hidden="true">
        <span>{divider}</span>
      </p>
    </div>
  );
}
