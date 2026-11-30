/**
 * Datos de la cuenta de New Bytes que la documentación (conecta.nb.com.ar)
 * declara como JSON genérico. Los nombres de campo salen de cómo los muestra
 * www.nb.com.ar: Mi vendedor, seriales de un pedido, Mis postventa y el fee de
 * dropshipping del carrito.
 */
import { asNumber, asRecord, asString, unwrapNbList } from "./new-bytes-client";

export interface NbSeller {
  name: string;
  role?: string;
  email?: string;
  phone?: string;
  /** Número para wa.me, solo dígitos. */
  whatsapp?: string;
}

/** GET miCuenta/miVendedor → { nameAgent, roleAgent, emailAgent, phoneAgent, whatsappAgent, razonSocial }. */
export function parseNbSeller(raw: unknown): NbSeller | null {
  const list = unwrapNbList(raw);
  const rec = asRecord(list.length === 1 ? list[0] : raw);
  if (!rec) return null;
  const name = asString(rec.nameAgent);
  if (!name) return null;
  const whatsapp = (asString(rec.whatsappAgent) ?? "").replace(/\D/g, "");
  return {
    name,
    role: asString(rec.roleAgent),
    email: asString(rec.emailAgent),
    phone: asString(rec.phoneAgent),
    ...(whatsapp.length >= 8 ? { whatsapp } : {}),
  };
}

/**
 * GET orders/X{sucursal}{albarán}/serials/{productId} → [{ Serials }].
 * Con error New Bytes devuelve { success: "Error", msg }.
 */
export function parseNbSerials(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const row of raw) {
    const rec = asRecord(row);
    const serial = rec ? asString(rec.Serials) ?? asString(rec.serial) : asString(row);
    if (serial && !out.includes(serial)) out.push(serial);
  }
  return out;
}

/** El pedido como lo pide New Bytes para los seriales: "X" + sucursal + albarán. */
export function nbSerialOrderKey(branch: string | number | undefined, albNumber: string | undefined): string | null {
  const b = branch == null ? "" : String(branch).trim();
  const n = (albNumber ?? "").trim();
  if (!b || !n) return null;
  return `X${b}${n}`;
}

export interface NbPostsale {
  rmaId: string;
  date?: string;
  status?: string;
  preStatus?: string;
  outboundStatus?: string;
  agent?: string;
  /** false = pre-ingreso (todavía no lo recibió New Bytes). */
  admitted?: boolean;
}

/** GET miCuenta/postventa → [{ rmaId, dateAdmission, status, preAfterSaleStatus, outboundStatus, agentName, admitted }]. */
export function parseNbPostsales(raw: unknown): NbPostsale[] {
  const out: NbPostsale[] = [];
  for (const row of unwrapNbList(raw)) {
    const rec = asRecord(row);
    const rmaId = rec ? asString(rec.rmaId) : undefined;
    if (!rec || !rmaId) continue;
    const admitted = rec.admitted;
    out.push({
      rmaId,
      date: asString(rec.dateAdmission) ?? asString(rec.initialDateEntry),
      status: asString(rec.status),
      preStatus: asString(rec.preAfterSaleStatus),
      outboundStatus: asString(rec.outboundStatus),
      agent: asString(rec.agentName),
      ...(admitted == null ? {} : { admitted: admitted === true || admitted === 1 || admitted === "1" || admitted === "true" }),
    });
  }
  return out;
}

export interface NbPostsaleLine {
  code?: string;
  sku?: string;
  description?: string;
  serial?: string;
  fail?: string;
  test?: string;
  report?: string;
  action?: string;
  deliveryDate?: string;
}

/** GET miCuenta/postventa/{rmaId} → renglones { productId, sku, description, serial, failDescription, testStatus, technicalReport, action, deliveryDate }. */
export function parseNbPostsaleLines(raw: unknown): NbPostsaleLine[] {
  let rows = unwrapNbList(raw);
  const rec = asRecord(raw);
  if (rows.length === 0 && rec) {
    for (const key of ["ticket", "items", "detail", "detalle"]) {
      if (Array.isArray(rec[key])) {
        rows = rec[key] as unknown[];
        break;
      }
    }
  }
  const out: NbPostsaleLine[] = [];
  for (const row of rows) {
    const r = asRecord(row);
    if (!r) continue;
    const line: NbPostsaleLine = {
      code: asString(r.productId),
      sku: asString(r.sku),
      description: asString(r.description),
      serial: asString(r.serial),
      fail: asString(r.failDescription),
      test: asString(r.testStatus),
      report: asString(r.technicalReport),
      action: asString(r.action),
      deliveryDate: asString(r.deliveryDate),
    };
    if (line.description || line.serial || line.code) out.push(line);
  }
  return out;
}

export interface NbDropshippingFee {
  percent: number | null;
  /** Neto, USD. */
  amount: number;
  /** Con IVA, USD. */
  finalAmount: number | null;
}

/** GET carrito/dropshippingFee → { enabled, percent, base, amount, finalAmount, currency }. Null si no hay fee. */
export function parseNbDropshippingFee(raw: unknown): NbDropshippingFee | null {
  const rec = asRecord(raw);
  if (!rec || rec.enabled === false) return null;
  const amount = asNumber(rec.amount);
  if (amount == null || amount <= 0) return null;
  return { percent: asNumber(rec.percent) ?? null, amount, finalAmount: asNumber(rec.finalAmount) ?? null };
}
