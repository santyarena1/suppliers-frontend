/**
 * Reglas y envío del alta, compartidos por /register y el formulario de la
 * landing (antes cada uno validaba distinto). Espejo de `RegisterDto` en el API.
 */
import { authApi, apiFailure } from "@/lib/api";
import { clearSession, getToken } from "@/lib/auth";

/**
 * Una cuenta nueva no convive con la sesión de otra persona en el mismo
 * navegador: con sesión abierta, /verify-email rebotaba a la app de la cuenta
 * anterior y el código nunca se podía cargar. El plan de prueba elegido se conserva.
 */
function leavePreviousSession() {
  if (typeof window === "undefined" || !getToken()) return;
  let trialPlan: string | null = null;
  try { trialPlan = localStorage.getItem("nodo.trialPlan"); } catch { /* sin almacenamiento */ }
  clearSession();
  try { if (trialPlan) localStorage.setItem("nodo.trialPlan", trialPlan); } catch { /* sin almacenamiento */ }
}

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 32;
/** Atributo `pattern` del input (sin anclas: el navegador las agrega). */
export const USERNAME_PATTERN_ATTR = "[A-Za-z0-9._\\-]+";
const USERNAME_RE = /^[A-Za-z0-9._-]+$/;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

export const USERNAME_HINT = "Con el que vas a entrar. De 3 a 32 caracteres: letras, números, punto, guion o guion bajo.";
export const PASSWORD_HINT = "Mínimo 8 caracteres.";

export interface SignupFields {
  username: string;
  email: string;
  password: string;
  confirm: string;
}

/** Primer problema del formulario, con el mismo texto que devolvería el API. `null` si está bien. */
export function signupProblem({ username, email, password, confirm }: SignupFields): string | null {
  const user = username.trim();
  if (user.length < USERNAME_MIN || user.length > USERNAME_MAX) return "El usuario tiene que tener entre 3 y 32 caracteres";
  if (!USERNAME_RE.test(user)) return "El usuario solo puede tener letras, números, punto, guion y guion bajo (sin espacios ni @)";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return "Ese mail no es válido. Revisalo (ej. nombre@tucomercio.com)";
  if (password.length < PASSWORD_MIN) return "La contraseña tiene que tener al menos 8 caracteres";
  if (password.length > PASSWORD_MAX) return "La contraseña puede tener hasta 128 caracteres";
  if (password !== confirm) return "Las contraseñas no coinciden";
  return null;
}

export function verifyEmailHref(email: string, opts: { sentRecently?: boolean } = {}): string {
  return `/verify-email?email=${encodeURIComponent(email)}${opts.sentRecently ? "&reciente=1" : ""}`;
}

/**
 * Crea la cuenta (o corrige un alta sin confirmar) y devuelve a dónde ir. Un
 * segundo «Crear cuenta» dentro del minuto (RESEND_COOLDOWN) también va a la
 * pantalla del código: el código ya salió. Si falla, tira el mensaje del API.
 */
export async function registerAccount(fields: Pick<SignupFields, "username" | "email" | "password">): Promise<string> {
  const username = fields.username.trim();
  const email = fields.email.trim();
  try {
    const res = await authApi.register(username, email, fields.password);
    leavePreviousSession();
    return verifyEmailHref(res.data?.email ?? email);
  } catch (err: unknown) {
    const failure = apiFailure(err);
    if (failure.code === "RESEND_COOLDOWN") {
      const sentTo = typeof failure.details?.email === "string" ? failure.details.email : email;
      leavePreviousSession();
      return verifyEmailHref(sentTo, { sentRecently: true });
    }
    throw new Error(failure.message || "No se pudo crear la cuenta. Probá de nuevo.");
  }
}
