import { nameConflict } from "./name-conflict";

describe("nameConflict: nombres que no pueden ser el mismo producto", () => {
  it.each([
    ["PILAS AA RECARGABLES USB-C TRUST X2", "Pila recargable Trust USB-C AAA x2 (pack)", "AA ≠ AAA"],
    ["Memoria Kingston Fury Beast 16GB DDR4 3200", "MEMORIA KINGSTON FURY BEAST 8 GB DDR4 3200MHZ", "16gb ≠ 8gb"],
    ["Fuente Gamemax 750W 80 Plus Gold", "Fuente Gamemax GX-850 850 W Gold", "750w ≠ 850w"],
    ["Monitor LG 24\" IPS", "Monitor LG 27 pulgadas IPS", "24in ≠ 27in"],
    ["Mouse Logitech G203 Lightsync", "MOUSE LOGITECH G502 HERO", "modelo g203 ≠ g502"],
  ])("%s / %s → %s", (a, b, reason) => {
    expect(nameConflict(a, b)).toBe(reason);
  });

  it.each([
    ["PILAS AA RECARGABLES USB-C TRUST X2", "Pila recargable Trust AA USB-C 2 unidades"],
    ["Disco SSD Kingston A400 480GB", "SSD KINGSTON A400 480G SATA SA400S37/480G"],
    ["Placa de video MSI RTX 4060 Ventus 2X 8GB", "VGA MSI GEFORCE RTX4060 VENTUS 2X BLACK 8G OC"],
    ["Mouse Logitech G203", "Mouse gamer Logitech negro"],
    ["Cable HDMI 2 metros", "CABLE HDMI 2.0 4K 2M"],
    ["Notebook Lenovo 15.6\" i5 8GB", "NOTEBOOK LENOVO IDEAPAD 15,6 PULGADAS CORE I5 8 GB"],
    ["", "algo"],
  ])("sin conflicto: %s / %s", (a, b) => {
    expect(nameConflict(a, b)).toBeNull();
  });
});
