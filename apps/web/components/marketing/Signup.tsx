"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertCircle, Check, Loader2 } from "lucide-react";
import { authApi, apiFailure } from "@/lib/api";
import TurnstileWidget from "@/components/TurnstileWidget";
import TeamCodeField from "@/components/team/TeamCodeField";
import { enterAuthenticated } from "@/lib/enter-session";
import { getToken, getUser } from "@/lib/auth";
import { Reveal } from "./Reveal";
import { rememberTrialPlan, TRIAL_DAYS } from "@/lib/trial-plan";
import GoogleSignInButton, { googleSignInEnabled } from "@/components/GoogleSignInButton";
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

const PERKS = [
  `${TRIAL_DAYS} días gratis de NODO Pro, sin tarjeta`,
  "Recorrido guiado con catálogo y pedidos de prueba",
  "Conectás tus distribuidores cuando quieras",
  "Tu equipo entra con sus propios usuarios",
];

export function Signup() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const showGoogle = googleSignInEnabled();
  // Con una sesión abierta en este navegador, la cuenta nueva la reemplaza: se avisa antes.
  const [openSession, setOpenSession] = useState<string | null>(null);
  useEffect(() => {
    if (getToken()) setOpenSession(getUser()?.username ?? "otra cuenta");
  }, []);

  async function onSubmit(e: React.FormEvent) {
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
      await enterAuthenticated(res.data.token, "");
    } catch (err: unknown) {
      setError(apiFailure(err).message || "No se pudo entrar con Google.");
      setLoading(false);
    }
  }

  return (
    <section id="probar" className="nl-section nl-divider relative scroll-mt-16 overflow-hidden">
      <div className="nl-glow" style={{ width: 700, height: 500, left: -260, bottom: -260 }} aria-hidden />
      <div className="nl-shell relative grid items-start gap-12 lg:grid-cols-[1fr_0.95fr] lg:gap-20">
        <Reveal>
          <h2 className="nl-h2">Probalo {TRIAL_DAYS} días gratis</h2>
          <p className="nl-lead mt-5">
            Creás tu cuenta y usás NODO Pro completo durante {TRIAL_DAYS} días, sin cargar tarjeta. Empezás con un
            recorrido guiado, conectás tus distribuidores y buscás de verdad. Al terminar la prueba pagás el plan para seguir.
          </p>
          <ul className="mt-8 flex flex-col gap-3">
            {PERKS.map((p) => (
              <li key={p} className="flex items-center gap-3 text-[0.975rem] text-[var(--fg)]">
                <Check className="h-4 w-4 text-[var(--accent-2)]" aria-hidden /> {p}
              </li>
            ))}
          </ul>
          <p className="mt-10 text-sm text-[var(--fg-3)]">
            ¿Ya tenés cuenta?{" "}
            <Link href="/login" className="text-[var(--fg-2)] underline underline-offset-4 hover:text-white">
              Entrar
            </Link>
          </p>
        </Reveal>

        <Reveal delay={100}>
          <form onSubmit={onSubmit} className="nl-surface p-6 sm:p-8" noValidate={false}>
            {error && (
              <div role="alert" className="mb-6 flex items-start gap-2.5 rounded-[10px] bg-[rgb(240_106_106/0.1)] px-3.5 py-3 text-sm text-[#f7a7a7] ring-1 ring-[rgb(240_106_106/0.35)]">
                <AlertCircle className="mt-px h-4 w-4 flex-shrink-0" aria-hidden />
                <span>{error}</span>
              </div>
            )}
            <div className="flex flex-col gap-5">
              <p className="rounded-[10px] bg-[var(--accent-soft)] px-3.5 py-2.5 text-sm text-[var(--fg-2)]">
                Probás NODO Pro {TRIAL_DAYS} días gratis. Después pagás el plan para seguir.
              </p>
              {openSession && (
                <p className="rounded-[10px] border border-[var(--line)] px-3.5 py-2.5 text-sm text-[var(--fg-2)]">
                  En este navegador está abierta la sesión de <strong className="text-[var(--fg)]">{openSession}</strong>. Al crear
                  la cuenta nueva se cierra. ¿Querías entrar a esa cuenta? <Link href="/" className="underline">Ir a NODO</Link>
                </p>
              )}
              <div className="flex flex-col gap-2">
                <label htmlFor="nl-user" className="text-sm font-medium text-[var(--fg)]">
                  Usuario
                </label>
                <input
                  id="nl-user"
                  className="nl-input"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  minLength={USERNAME_MIN}
                  maxLength={USERNAME_MAX}
                  pattern={USERNAME_PATTERN_ATTR}
                  title={USERNAME_HINT}
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                />
                <p className="text-xs text-[var(--fg-3)]">{USERNAME_HINT}</p>
              </div>
              <div className="flex flex-col gap-2">
                  <label htmlFor="nl-email" className="text-sm font-medium text-[var(--fg)]">
                    Email
                  </label>
                  <input
                    id="nl-email"
                    type="email"
                    className="nl-input"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                    required
                  />
                  <p className="text-xs text-[var(--fg-3)]">
                    Ahí te llega el código de confirmación y, después, la información de tu cuenta.
                  </p>
                </div>
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="flex flex-col gap-2">
                  <label htmlFor="nl-pass" className="text-sm font-medium text-[var(--fg)]">
                    Contraseña
                  </label>
                  <input
                    id="nl-pass"
                    type="password"
                    className="nl-input"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                    minLength={PASSWORD_MIN}
                    maxLength={PASSWORD_MAX}
                    required
                  />
                </div>
                  <div className="flex flex-col gap-2">
                    <label htmlFor="nl-pass2" className="text-sm font-medium text-[var(--fg)]">
                      Repetila
                    </label>
                    <input
                      id="nl-pass2"
                      type="password"
                      className="nl-input"
                      value={confirm}
                      onChange={(e) => setConfirm(e.target.value)}
                      autoComplete="new-password"
                      required
                    />
                  </div>
              </div>
              <p className="-mt-2 text-xs text-[var(--fg-3)]">{PASSWORD_HINT}</p>
              <TeamCodeField
                rowClassName="flex flex-col gap-2"
                labelClassName="text-sm font-medium text-[var(--fg)]"
                inputClassName="nl-input"
              />
              {/* Cloudflare: casi siempre invisible; aparece solo si quiere confirmar que hay una persona. */}
              <TurnstileWidget className="flex justify-center" />
              <button type="submit" disabled={loading} className="nl-btn nl-btn--primary mt-1 w-full disabled:opacity-60">
                {loading && <Loader2 className="nl-spin h-4 w-4" aria-hidden />}
                {loading ? "Creando la cuenta" : `Empezar mis ${TRIAL_DAYS} días gratis`}
              </button>
              {showGoogle && (
                <>
                  <p className="nl-alt" role="separator">
                    <span>o continuá con</span>
                  </p>
                  <GoogleSignInButton
                    className="nl-google"
                    onCredential={(token) => void handleGoogle(token)}
                    disabled={loading}
                  />
                </>
              )}
            </div>
          </form>
        </Reveal>
      </div>
    </section>
  );
}
