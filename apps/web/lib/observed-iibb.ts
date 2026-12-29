/** ¿Es una alícuota posible? De 0,25 en 0,25; lo demás quedó mal calculado. */
export function isRoundIibb(percent: number): boolean {
  return Number.isFinite(percent) && Math.abs(percent * 4 - Math.round(percent * 4)) < 0.021;
}

/**
 * Alícuota de percepción que surge de una cotización del portal.
 *
 * Los portales informan el importe, no el %. Dividirlo por el neto daba números
 * que no existen (7,7 % en vez de 7 %) porque algunos, como Elit, cobran la
 * percepción también sobre el envío. Se prueba con las dos bases y solo se
 * acepta un % redondo (de 0,25 en 0,25) que explique el importe dentro del
 * redondeo de centavos. Si ninguno cierra (compra mixta, un renglón que no
 * tributa) devuelve null: mejor no aprender nada que aprender mal.
 */
export function observedIibbPercent(perception: number | null | undefined, net: number | null | undefined, shipping?: number | null): number | null {
  const amount = Number(perception);
  const base = Number(net);
  if (!(amount > 0.0005) || !(base > 0)) return null;
  const ship = Number(shipping) > 0.005 ? Number(shipping) : 0;
  const bases = ship > 0 ? [base + ship, base] : [base];
  for (const step of [0.5, 0.25]) {
    for (const b of bases) {
      const raw = (amount / b) * 100;
      const round = Math.round(raw / step) * step;
      // Un centavo de redondeo pesa más en una compra chica.
      const tolerance = 0.01 + 0.6 / b;
      if (tolerance > 0.06) continue;
      if (round > 0 && round <= 100 && Math.abs(raw - round) <= tolerance) return round;
    }
  }
  return null;
}
