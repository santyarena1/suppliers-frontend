/**
 * Las alícuotas de percepción son números redondos (3 %, 7 %, 2,5 %). Un valor
 * como 7,7 % no existe: salía de dividir la percepción por el neto sin contar
 * el envío, que también tributa. Se acepta de 0,25 en 0,25.
 */
export function isRoundIibb(percent: number): boolean {
  return Number.isFinite(percent) && Math.abs(percent * 4 - Math.round(percent * 4)) < 0.021;
}

/** Percepción aprendida del carrito; las mal calculadas ya guardadas se ignoran hasta la próxima cotización. */
export function learnedIibb(value: unknown): number | null {
  if (value == null) return null;
  const n = Number(value);
  return isRoundIibb(n) ? Math.round(n * 4) / 4 : null;
}
