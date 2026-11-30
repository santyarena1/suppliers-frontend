"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { authApi, apiFailure } from "@/lib/api";
import TurnstileWidget from "@/components/TurnstileWidget";
import { enterAuthenticated } from "@/lib/enter-session";
import { rememberLastLogin } from "@/lib/auth";
import { ArrowLeft, ArrowRight, AlertCircle, Loader2 } from "lucide-react";
import NodoLogo from "@/components/NodoLogo";
import NodoWordmark from "@/components/NodoWordmark";
import DataField from "@/components/landing/DataField";
import GoogleSignInButton, { googleSignInEnabled } from "@/components/GoogleSignInButton";
import TeamCodeField from "@/components/team/TeamCodeField";
import { rememberTrialPlan, TRIAL_DAYS } from "@/lib/trial-plan";
import {
  PASSWORD_HINT,
  PASSWORD_MAX,
  PASSWORD_MIN,
  USERNAME_HINT,
  USERNAME_MAX,
  USERNAME_MIN,
  USERNAME_PATTERN_ATTR,
  registerAccount,
  signupProblem,
} from "@/lib/signup";
import "../(marketing)/landing.css";
import "../login/login.css";

/** Registro: la misma antesala que el login, con el mismo mundo. */
export default function RegisterPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const showGoogle = googleSignInEnabled();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const problem = signupProblem({ username, email, password, confirm });
    if (problem) {
      setError(problem);
      return;
    }
    setError("");
    setLoading(true);
    try {
      rememberTrialPlan("PRO");
      router.push(await registerAccount({ username, email, password }));
    } catch (err: unknown) {
      setError(err instanceof Error && err.message ? err.message : "No se pudo crear la cuenta. Probá de nuevo.");
      setLoading(false);
    }
  }

  async function handleGoogle(idToken: string) {
    setError("");
    setLoading(true);
    rememberTrialPlan("PRO");
    try {
      const res = await authApi.google(idToken);
      rememberLastLogin({ method: "google", identifier: "" });
      await enterAuthenticated(res.data.token, "");
    } catch (err: unknown) {
      setError(apiFailure(err).message || "No se pudo entrar con Google.");
      setLoading(false);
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
            <h1 className="lnd-display lnd-display--md">Creá tu cuenta y conectá tus proveedores</h1>
            <p className="lgn__lead">
              Con la cuenta creada cargás las credenciales que ya tenés en cada distribuidor. NODO
              no compra por vos: entra con tu usuario, al precio que tenés vos.
            </p>
            <Link href="/" className="lgn__back lnd-mono">
              <ArrowLeft className="w-3 h-3" />
              Ver cómo funciona
            </Link>
          </section>

          <section className="lnd-panel lnd-panel--sheer lgn__card">
            <p className="lnd-label">Registro</p>
            <h2 className="lgn__title">Crear cuenta</h2>
            <p className="lgn__lead" style={{ marginTop: "0.85rem", fontSize: "0.88rem" }}>
              Probás NODO Pro {TRIAL_DAYS} días gratis, sin tarjeta. Después pagás el plan para seguir.
            </p>

            {error && (
              <p className="lgn__msg is-bad">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                {error}
              </p>
            )}

            <form onSubmit={handleSubmit} className="lgn__form">
              <label className="lgn__row" data-field-row>
                <span className="lnd-label">Usuario</span>
                <input
                  type="text"
                  className="lnd-input"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Elegí un usuario"
                  required
                  autoFocus
                  autoComplete="username"
                  minLength={USERNAME_MIN}
                  maxLength={USERNAME_MAX}
                  pattern={USERNAME_PATTERN_ATTR}
                  title={USERNAME_HINT}
                  autoCapitalize="none"
                  spellCheck={false}
                />
                <span className="lgn__hint">{USERNAME_HINT}</span>
              </label>

              <label className="lgn__row" data-field-row>
                <span className="lnd-label">Email</span>
                <input
                  type="email"
                  className="lnd-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tu@email.com"
                  required
                  autoComplete="email"
                />
                <span className="lgn__hint">
                  Ahí te llega el código de confirmación y, después, la información de tu cuenta.
                </span>
              </label>

              <label className="lgn__row" data-field-row>
                <span className="lnd-label">Contraseña</span>
                <input
                  type="password"
                  className="lnd-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={PASSWORD_HINT}
                  required
                  minLength={PASSWORD_MIN}
                  maxLength={PASSWORD_MAX}
                  autoComplete="new-password"
                />
              </label>

              <label className="lgn__row" data-field-row>
                <span className="lnd-label">Confirmar contraseña</span>
                <input
                  type="password"
                  className="lnd-input"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  placeholder="Repetí la contraseña"
                  required
                  autoComplete="new-password"
                />
              </label>

              <TeamCodeField rowClassName="lgn__row" labelClassName="lnd-label" inputClassName="lnd-input" />

              {/* Cloudflare: casi siempre invisible; aparece solo si quiere confirmar que hay una persona. */}
              <TurnstileWidget className="flex justify-center" />
              <button type="submit" disabled={loading} className="lnd-btn lnd-btn--primary lgn__go">
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Creando
                  </>
                ) : (
                  <>
                    Crear cuenta
                    <ArrowRight className="w-4 h-4 lnd-btn__arrow" />
                  </>
                )}
              </button>
            </form>

            {showGoogle && (
              <>
                <p className="lgn__alt" role="separator">
                  <span>o continuá con</span>
                </p>
                <GoogleSignInButton className="lgn__google" onCredential={(token) => void handleGoogle(token)} disabled={loading} />
              </>
            )}

            <p className="lgn__foot">
              ¿Ya tenés cuenta? <Link href="/login">Ingresá</Link>
            </p>
          </section>
        </div>

        <p className="lgn__legal lnd-mono">© 2026 NODO</p>
      </div>
    </main>
  );
}
