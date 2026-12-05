import type { Provider } from "./api";

export type CredentialFieldType = "text" | "password";

export interface CredentialField {
  key: string;
  label: string;
  type: CredentialFieldType;
  required: boolean;
  placeholder?: string;
  help?: string;
  aliases?: string[];
  autoComplete?: string;
}

export interface CredentialSchema {
  title: string;
  intro: string;
  extra?: string;
  portalUrl?: string;
  portalLabel?: string;
  fields: CredentialField[];
}

export const PROVIDER_CREDENTIAL_SCHEMAS: Partial<Record<Provider, CredentialSchema>> = {
  NEW_BYTES: {
    title: "Conectar tu cuenta de NewBytes",
    intro:
      "Es la cuenta de tu organización: se guarda cifrada y la comparte todo tu equipo, así que tus compañeros no tienen que volver a cargarla.",
    extra:
      "Usuario y contraseña del portal habilitan catálogo completo, pedidos y cuenta corriente. El token de lista de precios es un respaldo opcional (solo catálogo CSV).",
    portalUrl: "https://www.nb.com.ar",
    portalLabel: "www.nb.com.ar",
    fields: [
      {
        key: "user",
        label: "Usuario",
        type: "text",
        required: true,
        placeholder: "Usuario de nb.com.ar",
        help: "El mismo usuario con el que entrás al portal.",
        aliases: ["username", "usuario"],
        autoComplete: "username",
      },
      {
        key: "password",
        label: "Contraseña",
        type: "password",
        required: true,
        placeholder: "Contraseña del portal",
        aliases: ["pass", "passwd"],
        autoComplete: "current-password",
      },
      {
        key: "token",
        label: "Token de lista de precios",
        type: "password",
        required: false,
        placeholder: "Opcional",
        help: "Respaldo si el login no está disponible. Lo sacás del portal, en la lista de precios CSV.",
        aliases: ["readToken"],
      },
    ],
  },
  INVID: {
    title: "Conectar tu cuenta de Invid",
    intro:
      "Es la cuenta de tu organización: se guarda cifrada y la comparte todo tu equipo.",
    extra: "Usuario y contraseña del portal invidcomputers.com.",
    portalUrl: "https://www.invidcomputers.com",
    portalLabel: "invidcomputers.com",
    fields: [
      {
        key: "username",
        label: "Usuario",
        type: "text",
        required: true,
        placeholder: "CUIT, 11 números sin guiones",
        help: "Invid usa el CUIT como usuario (por ejemplo 20123456789), no un nombre.",
        aliases: ["user", "usuari"],
        autoComplete: "username",
      },
      {
        key: "password",
        label: "Contraseña",
        type: "password",
        required: true,
        placeholder: "Contraseña del portal",
        aliases: ["pass", "passwd"],
        autoComplete: "current-password",
      },
    ],
  },
  AIR: {
    title: "Conectar tu cuenta de Air",
    intro:
      "Es la cuenta de tu organización: se guarda cifrada y la comparte todo tu equipo.",
    extra: "Usuario y contraseña del portal www.air-intra.com.",
    portalUrl: "https://www.air-intra.com",
    portalLabel: "www.air-intra.com",
    fields: [
      {
        key: "user",
        label: "Usuario",
        type: "text",
        required: true,
        placeholder: "Usuario de Air",
        aliases: ["username"],
        autoComplete: "username",
      },
      {
        key: "pass",
        label: "Contraseña",
        type: "password",
        required: true,
        placeholder: "Contraseña del portal",
        aliases: ["password"],
        autoComplete: "current-password",
      },
    ],
  },
  ELIT: {
    title: "Conectar tu cuenta de ELIT",
    intro:
      "Es la cuenta de tu organización: se guarda cifrada y la comparte todo tu equipo.",
    extra:
      "User ID y token sincronizan el catálogo (clientes.elit.com.ar). Nro. de cliente y contraseña del portal habilitan pedidos y cuenta corriente en elit.com.ar.",
    portalUrl: "https://www.elit.com.ar",
    portalLabel: "www.elit.com.ar",
    fields: [
      {
        key: "user_id",
        label: "User ID (API catálogo)",
        type: "text",
        required: false,
        placeholder: "User ID de la API de clientes",
        help: "Opcional si ya cargás nro. de cliente y contraseña. Sirve para sincronizar el catálogo.",
        aliases: ["userId", "user"],
      },
      {
        key: "token",
        label: "Token (API catálogo)",
        type: "password",
        required: false,
        placeholder: "Token de la API",
        aliases: ["apiToken"],
      },
      {
        key: "id",
        label: "Nº de cliente (portal)",
        type: "text",
        required: false,
        placeholder: "El mismo número con el que entrás a elit.com.ar",
        help: "Para pedidos y cta. cte. Si está vacío se usa el User ID.",
        aliases: ["clientId", "nroCliente"],
        autoComplete: "username",
      },
      {
        key: "password",
        label: "Contraseña del portal",
        type: "password",
        required: false,
        placeholder: "Contraseña de elit.com.ar",
        aliases: ["pass"],
        autoComplete: "current-password",
      },
      {
        key: "agent",
        label: "Agente (opcional)",
        type: "text",
        required: false,
        placeholder: "Solo si tu login es nro-agente",
        help: "El form de Elit parte nro-agente. Dejalo vacío si no aplica.",
      },
    ],
  },
  GRUPO_NUCLEO: {
    title: "Conectar tu cuenta de Grupo Núcleo",
    intro:
      "Es la cuenta de tu organización: se guarda cifrada y la comparte todo tu equipo.",
    extra: "ID de empresa, usuario y contraseña de la API de Grupo Núcleo.",
    fields: [
      {
        key: "id",
        label: "ID de empresa",
        type: "text",
        required: true,
        placeholder: "ID numérico",
        aliases: ["empresaId"],
      },
      {
        key: "username",
        label: "Usuario",
        type: "text",
        required: true,
        placeholder: "Usuario",
        aliases: ["user"],
        autoComplete: "username",
      },
      {
        key: "password",
        label: "Contraseña",
        type: "password",
        required: true,
        placeholder: "Contraseña",
        aliases: ["pass"],
        autoComplete: "current-password",
      },
    ],
  },
  CEVEN: {
    title: "Ceven",
    intro: "El catálogo público de ceven.com se sincroniza sin login.",
    extra:
      "Precios de lista en ARS (SuiteCommerce). No es precio mayorista autenticado — si más adelante hay cuenta, se puede cargar acá.",
    portalUrl: "https://www.ceven.com/catalogo",
    portalLabel: "ceven.com",
    fields: [],
  },
  DIAPSTORE: {
    title: "Diapstore",
    intro: "El catálogo público de diapstore.com se sincroniza sin login.",
    extra:
      "La vista pública de api.cumar.com.ar trae nombre, SKU, stock e imagen. El precio mayorista no viene en esa vista (unit_price llega null) — no se inventa.",
    portalUrl: "https://diapstore.com",
    portalLabel: "diapstore.com",
    fields: [
      {
        key: "account_id",
        label: "Account ID (opcional)",
        type: "text",
        required: false,
        placeholder: "Solo si Simple Gestion te da otra cuenta",
        aliases: ["accountId"],
      },
    ],
  },
  POLYTECH: {
    title: "Conectar tu cuenta de Polytech",
    intro:
      "Es la cuenta de tu organización en Gestión Resellers: se guarda cifrada y la comparte todo tu equipo.",
    extra:
      "Usuario y contraseña del portal sincronizan el catálogo (precios netos en USD, IVA y stock) y habilitan pedidos, direcciones y transportes. Si ya tenés la API Key, podés cargarla en lugar del usuario.",
    portalUrl: "https://beta.gestionresellers.com.ar",
    portalLabel: "Gestión Resellers",
    fields: [
      {
        key: "username",
        label: "Usuario",
        type: "text",
        required: false,
        placeholder: "Usuario del portal",
        aliases: ["user", "usuario"],
      },
      {
        key: "password",
        label: "Contraseña",
        type: "password",
        required: false,
        placeholder: "Contraseña del portal",
      },
      {
        key: "api_key",
        label: "API Key",
        type: "password",
        required: false,
        placeholder: "Opcional, si ya la tenés",
        help: "La devuelve el portal al iniciar sesión. Si la cargás, no hace falta usuario y contraseña.",
        aliases: ["apiKey", "key", "token"],
      },
    ],
  },
  MASNET: {
    title: "Conectar tu cuenta de Masnet",
    intro:
      "Es la cuenta de tu organización: se guarda cifrada y la comparte todo tu equipo.",
    extra:
      "Con el User ID y el token de la API, NODO baja el catálogo de Masnet (CSV): precios netos con IVA aparte, stock, marca, categoría e imagen. Se sincroniza como mucho cada 2 horas. Los pedidos se siguen haciendo en el portal de Masnet.",
    portalUrl: "https://masnet.com.ar",
    portalLabel: "masnet.com.ar",
    fields: [
      {
        key: "user_id",
        label: "User ID",
        type: "text",
        required: true,
        placeholder: "Ej.: api-12345",
        help: "El usuario de la API que te da Masnet (empieza con «api-»).",
        aliases: ["userId", "usuario"],
        autoComplete: "off",
      },
      {
        key: "token",
        label: "Token API",
        type: "password",
        required: true,
        placeholder: "Token de la API",
        aliases: ["api_token"],
        autoComplete: "off",
      },
    ],
  },
  MICROGLOBAL: {
    title: "Conectar tu cuenta de Microglobal",
    intro:
      "Es la cuenta de tu organización: se guarda cifrada y la comparte todo tu equipo.",
    extra:
      "Usa el web service de revendedores de Microglobal (WSMG): baja el catálogo completo con precio neto, IVA, impuestos internos, stock y EAN. No trae fotos. Se sincroniza como mucho cada 2 horas. Los pedidos se siguen haciendo en el portal de Microglobal.",
    portalUrl: "https://www.microglobal.com.ar",
    portalLabel: "microglobal.com.ar",
    fields: [
      {
        key: "cliente",
        label: "Código de cliente",
        type: "text",
        required: true,
        placeholder: "Tu número de cliente en Microglobal",
        aliases: ["client", "codigo_cliente"],
        autoComplete: "off",
      },
      {
        key: "usuario",
        label: "Usuario",
        type: "text",
        required: false,
        placeholder: "Dejalo vacío si sos el administrador",
        help: "Solo si Microglobal te dio un usuario aparte del administrador de la cuenta.",
        aliases: ["user", "username"],
        autoComplete: "username",
      },
      {
        key: "password",
        label: "Contraseña",
        type: "password",
        required: true,
        placeholder: "Contraseña del web service",
        aliases: ["pass"],
        autoComplete: "current-password",
      },
      {
        key: "moneda",
        label: "Moneda de los precios",
        type: "text",
        required: false,
        placeholder: "USD",
        help: "El catálogo de Microglobal no dice en qué moneda está el precio. Poné USD o ARS según tu lista; si lo dejás vacío se toma USD.",
        aliases: ["currency"],
        autoComplete: "off",
      },
    ],
  },
  PC_ARTS: {
    title: "Conectar tu cuenta de PC Arts",
    intro:
      "Es la cuenta de tu organización: se guarda cifrada y la comparte todo tu equipo.",
    extra:
      "Con el token de la API de PC Arts, NODO baja el catálogo y cruza stock y precio: neto en USD, IVA e impuestos internos aparte, marca, categoría e imagen. Se sincroniza como mucho cada 2 horas. Los pedidos se siguen haciendo en el portal de PC Arts.",
    portalUrl: "https://www.pcarts.com",
    portalLabel: "pcarts.com",
    fields: [
      {
        key: "api_token",
        label: "Token API",
        type: "password",
        required: true,
        placeholder: "Token de sesión de la API",
        help: "Se manda como x-session-token. Lo pedís a tu ejecutivo de PC Arts.",
        aliases: ["token", "session_token"],
        autoComplete: "off",
      },
    ],
  },
  NEW_TREE: {
    title: "Conectar tu cuenta de New Tree",
    intro:
      "Es la cuenta de tu organización: se guarda cifrada y la comparte todo tu equipo.",
    extra:
      "La API (usuario, contraseña, company, web service y client_id que te da New Tree) sincroniza el catálogo con tus precios. Usuario y contraseña del portal www.newtree.com.ar habilitan pedidos y cuenta corriente. Podés cargar una, la otra o las dos.",
    portalUrl: "https://www.newtree.com.ar",
    portalLabel: "www.newtree.com.ar",
    fields: [
      {
        key: "api_username",
        label: "Usuario API",
        type: "text",
        required: false,
        placeholder: "pUsername que te dio New Tree",
        help: "Catálogo por la API de GlobalBluePoint (wserpconnect.asmx).",
        aliases: ["apiUser", "PUSERNAME"],
      },
      {
        key: "api_password",
        label: "Contraseña API",
        type: "password",
        required: false,
        placeholder: "pPassword",
        aliases: ["apiPassword", "PPASSWORD"],
      },
      {
        key: "company",
        label: "Company",
        type: "text",
        required: false,
        placeholder: "pCompany, ej. 18",
        aliases: ["PCOMPANY"],
      },
      {
        key: "webservice",
        label: "Web service",
        type: "text",
        required: false,
        placeholder: "pWebService, ej. 1000",
        aliases: ["web_service", "PWEBSERVICE"],
      },
      {
        key: "client_id",
        label: "Client ID",
        type: "text",
        required: false,
        placeholder: "client_id para getArticulos",
        aliases: ["clientId"],
      },
      {
        key: "username",
        label: "Usuario del portal",
        type: "text",
        required: false,
        placeholder: "Usuario o mail de newtree.com.ar",
        help: "Para pedidos y cuenta corriente.",
        aliases: ["user", "email", "usuario"],
        autoComplete: "username",
      },
      {
        key: "password",
        label: "Contraseña del portal",
        type: "password",
        required: false,
        placeholder: "Contraseña de newtree.com.ar",
        aliases: ["pass"],
        autoComplete: "current-password",
      },
    ],
  },
  HDC: {
    title: "Conectar tu cuenta de HDC",
    intro: "HDC corre sobre GlobalBluePoint (mismo SOAP que NewTree). Se guarda cifrada y es solo tuya.",
    extra: "Portal hdcsa.com.ar. Falta una llamada autenticada para mapear el catálogo.",
    portalUrl: "https://www.hdcsa.com.ar",
    portalLabel: "hdcsa.com.ar",
    fields: [
      { key: "username", label: "Usuario", type: "text", required: true, aliases: ["user"], autoComplete: "username" },
      { key: "password", label: "Contraseña", type: "password", required: true, aliases: ["pass"], autoComplete: "current-password" },
    ],
  },
  SOLUTION_BOX: {
    title: "Conectar tu cuenta de Solution Box",
    intro:
      "Es la cuenta de tu organización: se guarda cifrada y la comparte todo tu equipo.",
    extra:
      "Mail y contraseña de www.solutionbox.com.ar: traen el catálogo con tus precios, stock e IVA, y habilitan pedidos, historial y facturas. Si Solution Box te dio usuario y contraseña de su API (lxc.solutionbox.com.ar), cargalos también: el catálogo sale de la API, con impuestos internos, y se puede sincronizar cada 1 hora en vez de cada 12. Pedidos y facturas siguen saliendo del sitio.",
    portalUrl: "https://www.solutionbox.com.ar",
    portalLabel: "www.solutionbox.com.ar",
    fields: [
      {
        key: "email",
        label: "Mail del portal",
        type: "text",
        required: true,
        placeholder: "Mail con el que entrás a solutionbox.com.ar",
        aliases: ["user", "username", "usuario", "api_user"],
        autoComplete: "username",
      },
      {
        key: "password",
        label: "Contraseña del portal",
        type: "password",
        required: true,
        placeholder: "Contraseña del sitio",
        aliases: ["pass", "api_password"],
        autoComplete: "current-password",
      },
      {
        key: "sb_api_user",
        label: "Usuario de la API",
        type: "text",
        required: false,
        placeholder: "Usuario API que te da Solution Box",
        help: "No es el mail del sitio: lo entrega Solution Box para lxc.solutionbox.com.ar.",
        autoComplete: "off",
      },
      {
        key: "sb_api_password",
        label: "Contraseña de la API",
        type: "password",
        required: false,
        placeholder: "Contraseña API",
        autoComplete: "off",
      },
    ],
  },
  GC: {
    title: "Gaming City",
    intro: "La lista de precios es pública (Google Sites / Apps Script). No pide login.",
    extra:
      "Solo trae producto y precio (ARS, IVA incluido), sin SKU ni stock. Subí el Excel en la pestaña Listas.",
    portalUrl: "https://sites.google.com/view/gcgremio/lista-general",
    portalLabel: "Lista Gaming City",
    fields: [],
  },
  ASHIR: {
    title: "Conectar tu cuenta de Ashir",
    intro: "Ashir no tiene API. El precio de tu local entra por el Excel, en la pestaña Listas.",
    extra: "La planilla no se comparte con otros comercios: el precio queda en esta organización.",
    portalUrl: "https://ashir.com.ar",
    portalLabel: "ashir.com.ar",
    fields: [
      { key: "user", label: "Usuario", type: "text", required: false, aliases: ["username"], autoComplete: "username" },
      { key: "password", label: "Contraseña", type: "password", required: false, aliases: ["pass"], autoComplete: "current-password" },
    ],
  },
  DISTECNA: {
    title: "Conectar tu cuenta de Distecna",
    intro:
      "Es la cuenta de tu organización: se guarda cifrada y la comparte todo tu equipo.",
    extra:
      "La API Key (Camino A) sincroniza el catálogo. Usuario y contraseña de la API (Camino B) habilitan pedidos, condición de pago y direcciones de entrega. Pedilos a api@distecna.com.",
    portalUrl: "https://www.distecna.com",
    portalLabel: "distecna.com",
    fields: [
      {
        key: "api_key",
        label: "API Key",
        type: "password",
        required: false,
        placeholder: "x-apikey de catálogo",
        help: "La manda Sistemas de Distecna. Con esto alcanza para sincronizar precios y stock.",
        aliases: ["apiKey", "token"],
      },
      {
        key: "user",
        label: "Usuario API (pedidos)",
        type: "text",
        required: false,
        placeholder: "Usuario JWT de la API V2",
        help: "Camino B: login para crear pedidos. Distinto de la API Key.",
        aliases: ["username", "userName"],
        autoComplete: "username",
      },
      {
        key: "password",
        label: "Contraseña API (pedidos)",
        type: "password",
        required: false,
        placeholder: "Contraseña JWT",
        aliases: ["pass"],
        autoComplete: "current-password",
      },
      {
        key: "environment",
        label: "Entorno",
        type: "text",
        required: false,
        placeholder: "prod",
        help: "prod (producción) o qa (homologación). El catálogo V1 siempre va a api.distecna.com.",
        aliases: ["env"],
      },
    ],
  },
};

export function emptyValues(schema: CredentialSchema): Record<string, string> {
  return Object.fromEntries(schema.fields.map((field) => [field.key, ""]));
}

/** Une lo guardado con el schema: si solo había token, igual aparecen usuario y contraseña vacíos. */
export function valuesFromSaved(
  schema: CredentialSchema,
  saved: Record<string, string>
): Record<string, string> {
  const values = emptyValues(schema);
  for (const field of schema.fields) {
    const keys = [field.key, ...(field.aliases ?? [])];
    for (const key of keys) {
      const raw = saved[key];
      if (raw != null && String(raw).length > 0) {
        values[field.key] = String(raw);
        break;
      }
    }
  }
  return values;
}

export function toSavePayload(
  schema: CredentialSchema,
  values: Record<string, string>
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const field of schema.fields) {
    const value = (values[field.key] ?? "").trim();
    if (value) out[field.key] = value;
  }
  return out;
}

export function validateCredentialValues(
  provider: Provider,
  values: Record<string, string>
): string | null {
  const schema = PROVIDER_CREDENTIAL_SCHEMAS[provider];
  if (!schema) {
    const hasAny = Object.values(values).some((value) => value.trim());
    return hasAny ? null : "Cargá al menos un campo.";
  }

  if (provider === "NEW_BYTES") {
    const user = (values.user ?? "").trim();
    const password = (values.password ?? "").trim();
    const token = (values.token ?? "").trim();
    if (user && password) return null;
    if (token) return null;
    if (user || password) {
      return "Completá usuario y contraseña juntos, o el token de lista de precios.";
    }
    return "Cargá usuario y contraseña de nb.com.ar, o el token de lista de precios.";
  }

  if (provider === "SOLUTION_BOX") {
    // Portal (catálogo, pedidos y facturas) y/o API oficial (solo catálogo): cada par va completo.
    const email = (values.email ?? "").trim();
    const password = (values.password ?? "").trim();
    const apiUser = (values.sb_api_user ?? "").trim();
    const apiPassword = (values.sb_api_password ?? "").trim();
    if ((email || password) && !(email && password)) return "Cargá el mail y la contraseña del portal juntos.";
    if ((apiUser || apiPassword) && !(apiUser && apiPassword)) return "Cargá el usuario y la contraseña de la API juntos.";
    if (email && password) return null;
    if (apiUser && apiPassword) return null;
    return "Cargá el mail y la contraseña con los que entrás a solutionbox.com.ar.";
  }

  if (provider === "ELIT") {
    const userId = (values.user_id ?? "").trim();
    const token = (values.token ?? "").trim();
    const password = (values.password ?? "").trim();
    const id = (values.id ?? "").trim();
    if ((id || userId) && password) return null;
    if (userId && token) return null;
    if (password) return "Cargá el nº de cliente junto con la contraseña del portal.";
    return "Cargá nro. de cliente y contraseña del portal, o user id y token de catálogo.";
  }

  if (provider === "NEW_TREE") {
    const api = ["api_username", "api_password", "company", "webservice", "client_id"].map((k) => (values[k] ?? "").trim());
    const apiFilled = api.filter(Boolean).length;
    const portal = Boolean((values.username ?? "").trim() && (values.password ?? "").trim());
    if (apiFilled > 0 && apiFilled < api.length) {
      return "Completá los cinco datos de la API (usuario, contraseña, company, web service y client_id).";
    }
    if (apiFilled === api.length || portal) return null;
    if ((values.username ?? "").trim() || (values.password ?? "").trim()) {
      return "Completá usuario y contraseña del portal juntos.";
    }
    return "Cargá las credenciales de la API de New Tree, las del portal, o las dos.";
  }

  if (provider === "POLYTECH") {
    const user = (values.username ?? values.user ?? "").trim();
    const password = (values.password ?? "").trim();
    const apiKey = (values.api_key ?? values.token ?? "").trim();
    if ((user || password) && !(user && password)) {
      return "Cargá usuario y contraseña del portal juntos.";
    }
    if (apiKey || (user && password)) return null;
    return "Cargá usuario y contraseña de Gestión Resellers, o la API Key.";
  }

  if (provider === "MICROGLOBAL") {
    const moneda = (values.moneda ?? "").trim().toUpperCase();
    if (moneda && moneda !== "USD" && moneda !== "ARS") return "La moneda tiene que ser USD o ARS.";
  }

  if (provider === "DISTECNA") {
    const apiKey = (values.api_key ?? values.token ?? "").trim();
    const user = (values.user ?? values.username ?? "").trim();
    const password = (values.password ?? "").trim();
    const env = (values.environment ?? "").trim().toLowerCase();
    if (env && env !== "prod" && env !== "qa") {
      return "El entorno tiene que ser prod o qa.";
    }
    if ((user || password) && !(user && password)) {
      return "Cargá usuario y contraseña de pedidos juntos.";
    }
    if (apiKey || (user && password)) return null;
    return "Cargá la API Key de catálogo, o usuario y contraseña de pedidos.";
  }

  for (const field of schema.fields) {
    if (field.required && !(values[field.key] ?? "").trim()) {
      return `Falta ${field.label.toLowerCase()}.`;
    }
  }
  return null;
}

export function hasNewBytesPortalLogin(values: Record<string, string>): boolean {
  return Boolean((values.user ?? "").trim() && (values.password ?? "").trim());
}

export function hasElitPortalLogin(values: Record<string, string>): boolean {
  const id = (values.id ?? values.user_id ?? "").trim();
  const password = (values.password ?? "").trim();
  return Boolean(id && password);
}
