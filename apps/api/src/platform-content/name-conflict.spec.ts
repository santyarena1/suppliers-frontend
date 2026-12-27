import { nameConflict } from "./name-conflict";

describe("nameConflict: nombres que no pueden ser el mismo producto", () => {
  it.each([
    ["PILAS AA RECARGABLES USB-C TRUST X2", "Pila recargable Trust USB-C AAA x2 (pack)", "AA ≠ AAA"],
    ["Memoria Kingston Fury Beast 16GB DDR4 3200", "MEMORIA KINGSTON FURY BEAST 8 GB DDR4 3200MHZ", "16gb ≠ 8gb"],
    ["Fuente Gamemax 750W 80 Plus Gold", "Fuente Gamemax GX-850 850 W Gold", "750w ≠ 850w"],
    ["Monitor LG 24\" IPS", "Monitor LG 27 pulgadas IPS", "24in ≠ 27in"],
    ["VGA ASUS RTX 5070 TI TUF 16G", "ASUS GEFORCE RTX 5080 PRIME OC EDITION 16G", "modelo 5070 ≠ 5080"],
    ["Memoria Kingston Fury Beast 16GB DDR5 6000MHz", "Memoria Ram KINGSTON Fury Beast 16GB DDR5 5600MHz", "6000mhz ≠ 5600mhz"],
    ["CINTA P/ROTU BROTHER BTAG 231 12MM", "CINTA P/ROTU BROTHER BTAG 135 12MM", "modelo 231 ≠ 135"],
    ["SERVER DELL R360 X-6333P/32GB/2TB", "SERVER DELL R360 X-6333P/16GB/2TB", "32gb ≠ 16gb"],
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
    ["Monitor MSI MAG 245F 23.8\" Full HD", "Monitor Gamer Msi 24\" Mag 245F Fhd"],
    ["Parlantes Genius SP-HF800 BT,Wood,AR,100-240V", "PARLANTES GENIUS SP-HF800BT BT5.3 WOOD 220V"],
    ["Mouse Logitech G Pro X Superlight 2 White 910-006637", "Mouse Gamer Logitech G Pro X Superlight 2 Lightspeed Blanco Lat-272"],
    ["Mouse Logitech G203 Gaming Lightsync Blue 910-005795", "MOUSE GAMER LOGITECH G203 LIGHTSYNC BLUE RGB 8000 DPI (910-005792)"],
    ["PC Lenovo ThinCentre Neo 55s , Gen 6, Ryzen 5 220, 8GB", "PC LENOVO NEO 55S R5 8G 512 SSD FREE"],
    ["Procesador INTEL Core i7-12700F 1.60GHz LGA1700", "Microprocesador Intel I7-12700f 2.10GHz Socket 1700"],
    ["AURICULAR JBL T125 BLUETOOTH NEGRO  (9712)", "JBL AURICULAR BLUETHOOT TUNE 125BT BLACK"],
    ["Disco SSD M.2 KINGSTON FURY RENEGADE 1000 GB NVMe GEN4", "SSD M.2 NVME 1TB G4 KINGSTON FURY C/DISIPADOR"],
    ["TAPO C200 Camara IP Mov Remoto Day/Night SD Wifi (5013)", "CAM.IP IN TP LINK CAMARA Wi-Fi INDOOR 1080P"],
    ["HD Seagate Interno 4Tb SATA III SkyHawk 256Mb 5400 RPM", "DISCO HDD 4TB SEAGATE SKYHAWK SURVEILLANCE CMR 256MB ST4000VX016"],
    ["Gabinete Corsair FRAME 4000X RS Mid-Tower TG Fan x3 White (3885", "Gabinete Corsair FRAME 4000X RS Mid-Tower TG Fan x3 White (8835)"],
  ])("sin conflicto: %s / %s", (a, b) => {
    expect(nameConflict(a, b)).toBeNull();
  });
});
