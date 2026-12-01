"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { authApi, apiFailure } from "@/lib/api";
import TurnstileWidget from "@/components/TurnstileWidget";
import { enterAuthenticated } from "@/lib/enter-session";
import { registerAccount, verifyEmailHref, USERNAME_MAX, PASSWORD_MAX } from "@/lib/signup";
import { ArrowLeft, AlertCircle, Loader2 } from "lucide-react";
import NodoLogo from "@/components/NodoLogo";
import NodoWordmark from "@/components/NodoWordmark";
import DataField from "@/components/landing/DataField";
import "../(marketing)/landing.css";
import "../login/login.css";

/** Espera entre reenvíos (la misma que exige el API). */
const RESEND_WAIT_S = 60;

type Sending = "idle" | "auto" | "manual";

export default function VerifyEmailPage() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState<Sending>("idle");
  const [wait, setWait] = useState(0);
  const [fixing, setFixing] = useState(false);
  const autoResent = useRef(false);

  // Cuenta regresiva del botón «Reenviar código».
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get("email")?.trim() ?? "";
    setEmail(fromUrl);
    if (!fromUrl) return;
    if (params.get("desde") === "login") {
      // Viene de un login sin confirmar: no se sabe si tiene un código vigente, se pide uno.
      if (autoResent.current) return;
      autoResent.current = true;
      void resend(fromUrl, "auto");
      return;
    }
    if (params.get("reciente") === "1") {
      setInfo("Ya te habíamos mandado el código hace menos de un minuto. Revisá la bandeja de entrada y el spam.");
    }
    // Recién registrado: el código acaba de salir.
    setWait(RESEND_WAIT_S);
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email) {
      setError("Falta el email. Volvé a registrarte.");
      return;
    }
    setError("");
    setInfo("");
    setLoading(true);
    try {
      const res = await authApi.verifyEmail(email, code.trim());
      await enterAuthenticated(res.data.token, "");
    } catch (err: unknown) {
      setError(apiFailure(err).message || "No se pudo confirmar el código.");
      setLoading(false);
    }
  }

  async function resend(to: string, mode: Exclude<Sending, "idle">) {
    if (!to) return;
    setError("");
    setInfo("");
    setSending(mode);
    try {
      await authApi.resendVerification(to);
      setInfo(`Te mandamos un código nuevo a ${to}. Puede tardar un par de minutos; revisá también el spam.`);
      setWait(RESEND_WAIT_S);
    } catch (err: unknown) {
      const fail = apiFailure(err);
      if (fail.code === "RESEND_COOLDOWN") {
        setInfo("Ya te mandamos un código hace menos de un minuto. Revisá la bandeja de entrada y el spam.");
        setWait(RESEND_WAIT_S);
      } else {
        setError(fail.message || "No se pudo mandar el código. Probá de nuevo en un rato.");
      }
    } finally {
      setSending("idle");
    }
  }

  return (
    <main className="lnd lgn">
      <DataField className="lgn__field" />
      <div className="lnd-vignette" aria-hidden="true" />
      <div className="lnd-grain" aria-hidden="true" />

      <div className="lgn__wrap">
        <Link href="/" className="lgn__brand">
          <NodoLogo className="w-7 h-7" />
          <span>
            <NodoWordmark className="h-3.5" />
            <em className="lnd-mono">Buscador mayorista</em>
          </span>
        </Link>

        <div className="lgn__grid">
          <section className="lgn__pitch">
            <h1 className="lnd-display lnd-display--md">Confirmá que el mail es tuyo</h1>
            <p className="lgn__lead">
              Te mandamos un código de 6 dígitos. Cargalo acá y entrás a NODO. Vale 15 minutos.
            </p>
            <Link href="/register" className="lgn__back lnd-mono">
              <ArrowLeft className="w-3 h-3" />
              Volver al registro
            </Link>
          </section>

          <section className="lnd-panel lnd-panel--sheer lgn__card">
            <p className="lnd-label">Verificación</p>
            <h2 className="lgn__title">Código de 6 dígitos</h2>
            <p className="lgn__lead" style={{ marginTop: "0.85rem", fontSize: "0.88rem" }}>
              {!email ? (
                <>Falta el email. Empezá de nuevo desde el registro.</>
              ) : sending === "auto" ? (
                <>
                  Te estamos mandando un código nuevo a <strong>{email}</strong>…
                </>
              ) : (
                <>
                  Lo mandamos a <strong>{email}</strong>. Si no está en la bandeja de entrada, revisá el spam.
                </>
              )}
            </p>

            {error && (
              <p className="lgn__msg is-bad">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                {error}
              </p>
            )}
            {info && !error && <p className="lgn__msg is-ok">{info}</p>}

            {fixing ? (
              <FixEmailForm
                onCancel={() => setFixing(false)}
                onFixed={(newEmail, sentNow) => {
                  setFixing(false);
                  setEmail(newEmail);
                  setCode("");
                  setError("");
                  window.history.replaceState(window.history.state, "", verifyEmailHref(newEmail));
                  if (sentNow) {
                    setInfo(`Listo: corregimos el mail y te mandamos el código a ${newEmail}.`);
                  } else {
                    setInfo(`Corregimos el mail a ${newEmail}. Esperá un minuto y tocá «Reenviar código» para recibirlo ahí.`);
                  }
                  setWait(RESEND_WAIT_S);
                }}
              />
            ) : (
              <form onSubmit={handleSubmit} className="lgn__form">
                <label className="lgn__row" data-field-row>
                  <span className="lnd-label">Código</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="\d{6}"
                    maxLength={6}
                    className="lnd-input lgn__otp"
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="000000"
                    required
                    autoFocus
                  />
                </label>

                {/* Cloudflare: casi siempre invisible; aparece solo si quiere confirmar que hay una persona. */}
                <TurnstileWidget className="flex justify-center" />
                <button type="submit" disabled={loading || code.length !== 6} className="lnd-btn lnd-btn--primary lgn__go">
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Confirmando
                    </>
                  ) : (
                    "Confirmar email"
                  )}
                </button>
              </form>
            )}

            {!fixing && (
              <>
                <p className="lgn__foot">
                  ¿No te llegó?{" "}
                  <button
                    type="button"
                    className="lgn__textbtn"
                    onClick={() => void resend(email, "manual")}
                    disabled={sending !== "idle" || !email || wait > 0}
                  >
                    {sending !== "idle" ? "Mandando…" : wait > 0 ? `Reenviar código (${wait} s)` : "Reenviar código"}
                  </button>
                </p>
                <p className="lgn__foot" style={{ marginTop: "0.5rem" }}>
                  ¿Mail equivocado?{" "}
                  <button type="button" className="lgn__textbtn" onClick={() => setFixing(true)}>
                    Corregilo
                  </button>
                </p>
              </>
            )}
          </section>
        </div>

        <p className="lgn__legal lnd-mono">© 2026 NODO</p>
      </div>
    </main>
  );
}

/**
 * Corregir el mail de un alta sin confirmar: con el usuario y la contraseña que
 * eligió se reenvía el registro con el mail bien escrito (el API lo reconoce y
 * actualiza el mail en vez de decir "usuario en uso").
 */
function FixEmailForm({ onCancel, onFixed }: { onCancel: () => void; onFixed: (email: string, sentNow: boolean) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const href = await registerAccount({ username, email: newEmail, password });
      const sentTo = new URL(href, window.location.origin).searchParams.get("email") ?? newEmail.trim();
      onFixed(sentTo, !href.includes("reciente=1"));
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "";
      setError(
        /ya está en uso|ya está registrado/i.test(message)
          ? "No coinciden el usuario y la contraseña de la cuenta sin confirmar, o ese mail ya es de otra cuenta."
          : message || "No se pudo corregir el mail. Probá de nuevo."
      );
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="lgn__form">
      <p className="lgn__hint">Poné el usuario y la contraseña que elegiste al registrarte, y el mail bien escrito.</p>
      {error && (
        <p className="lgn__msg is-bad">
          <AlertCircle className="w-4 h-4 flex-shrink-0" />
          {error}
        </p>
      )}
      <label className="lgn__row" data-field-row>
        <span className="lnd-label">Usuario</span>
        <input
          type="text"
          className="lnd-input"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoComplete="username"
          maxLength={USERNAME_MAX}
          autoCapitalize="none"
          spellCheck={false}
          required
          autoFocus
        />
      </label>
      <label className="lgn__row" data-field-row>
        <span className="lnd-label">Contraseña</span>
        <input
          type="password"
          className="lnd-input"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          maxLength={PASSWORD_MAX}
          required
        />
      </label>
      <label className="lgn__row" data-field-row>
        <span className="lnd-label">Mail correcto</span>
        <input
          type="email"
          className="lnd-input"
          value={newEmail}
          onChange={(e) => setNewEmail(e.target.value)}
          placeholder="tu@email.com"
          autoComplete="email"
          required
        />
      </label>
      <TurnstileWidget className="flex justify-center" />
      <button type="submit" disabled={busy} className="lnd-btn lnd-btn--primary lgn__go">
        {busy ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            Corrigiendo
          </>
        ) : (
          "Corregir y mandar el código"
        )}
      </button>
      <p className="lgn__foot">
        <button type="button" className="lgn__textbtn" onClick={onCancel}>
          Cancelar
        </button>
      </p>
    </form>
  );
}
