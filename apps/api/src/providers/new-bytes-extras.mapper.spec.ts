import {
  nbSerialOrderKey,
  parseNbDropshippingFee,
  parseNbPostsaleLines,
  parseNbPostsales,
  parseNbSeller,
  parseNbSerials,
} from "./new-bytes-extras.mapper";

// Formas de www.nb.com.ar (Mi vendedor, Mis pedidos → Ver seriales, Mis postventa), con valores de ejemplo.
describe("new-bytes-extras.mapper", () => {
  it("lee el vendedor y deja el WhatsApp en dígitos", () => {
    expect(
      parseNbSeller({
        nameAgent: "Ana Pérez",
        roleAgent: "Ejecutiva de cuentas",
        emailAgent: "ana@example.test",
        phoneAgent: "011 4000-0000",
        whatsappAgent: "+54 9 11 5000-0000",
        razonSocial: "Comercio",
      })
    ).toEqual({
      name: "Ana Pérez",
      role: "Ejecutiva de cuentas",
      email: "ana@example.test",
      phone: "011 4000-0000",
      whatsapp: "5491150000000",
    });
    expect(parseNbSeller(null)).toBeNull();
    expect(parseNbSeller({})).toBeNull();
  });

  it("lee los seriales y descarta el error de New Bytes", () => {
    expect(parseNbSerials([{ Serials: "SN1" }, { Serials: "SN2" }, { Serials: "SN1" }])).toEqual(["SN1", "SN2"]);
    expect(parseNbSerials({ success: "Error", msg: "Sin seriales" })).toEqual([]);
    expect(nbSerialOrderKey("0002", "123456")).toBe("X0002123456");
    expect(nbSerialOrderKey(undefined, "1")).toBeNull();
  });

  it("lee las gestiones de postventa", () => {
    expect(
      parseNbPostsales([
        { rmaId: 77, dateAdmission: "01/11/2026", status: "En revisión", preAfterSaleStatus: "", outboundStatus: "Pendiente", agentName: "Juan", admitted: true },
        { rmaId: null },
      ])
    ).toEqual([
      { rmaId: "77", date: "01/11/2026", status: "En revisión", preStatus: undefined, outboundStatus: "Pendiente", agent: "Juan", admitted: true },
    ]);
  });

  it("lee los renglones de una postventa", () => {
    expect(
      parseNbPostsaleLines([
        { productId: 10, sku: "ABC", description: "Mouse", serial: "S1", failDescription: "No enciende", testStatus: "Falla confirmada", technicalReport: "Placa", action: "Cambio", deliveryDate: "05/11/2026" },
      ])
    ).toEqual([
      { code: "10", sku: "ABC", description: "Mouse", serial: "S1", fail: "No enciende", test: "Falla confirmada", report: "Placa", action: "Cambio", deliveryDate: "05/11/2026" },
    ]);
  });

  it("solo informa el fee de dropshipping cuando está activo", () => {
    expect(parseNbDropshippingFee({ enabled: true, percent: 3, base: 100, amount: 3, finalAmount: 3.63, currency: "USD" })).toEqual({
      percent: 3,
      amount: 3,
      finalAmount: 3.63,
    });
    expect(parseNbDropshippingFee({ enabled: false, amount: 3 })).toBeNull();
    expect(parseNbDropshippingFee({ enabled: true, amount: 0 })).toBeNull();
    expect(parseNbDropshippingFee(null)).toBeNull();
  });
});
