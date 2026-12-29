import { forgetSharedPreviews, SHARED_PREVIEW_MS, sharedPreview } from "./shared-preview";

const input = { items: [{ code: "1", qty: 1 }] };

describe("sharedPreview", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    forgetSharedPreviews("t", "INVID");
    forgetSharedPreviews("t2", "INVID");
  });

  it("varias pestañas con el mismo carrito arman uno solo", async () => {
    const task = jest.fn(async () => ({ stockOk: true }));
    await Promise.all([1, 2, 3].map(() => sharedPreview("t", "INVID", input, task)));
    await sharedPreview("t", "INVID", input, task);
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("otro carrito u otro comercio no comparten", async () => {
    const task = jest.fn(async () => ({ stockOk: true }));
    await sharedPreview("t", "INVID", input, task);
    await sharedPreview("t", "INVID", { items: [{ code: "1", qty: 2 }] }, task);
    await sharedPreview("t2", "INVID", input, task);
    expect(task).toHaveBeenCalledTimes(3);
  });

  it("no guarda errores, faltas de stock ni avisos del portal", async () => {
    const fail = jest.fn(async () => { throw new Error("caído"); });
    await expect(sharedPreview("t", "INVID", input, fail)).rejects.toThrow("caído");
    const short = jest.fn(async () => ({ stockOk: false }));
    await sharedPreview("t", "INVID", input, short);
    const pending = jest.fn(async () => ({ stockOk: true, sync: { addedInPortal: [{ code: "9" }] } }));
    await sharedPreview("t", "INVID", input, pending);
    const ok = jest.fn(async () => ({ stockOk: true }));
    await sharedPreview("t", "INVID", input, ok);
    expect(ok).toHaveBeenCalledTimes(1);
  });

  it("vence, y se olvida al mandar un pedido", async () => {
    const task = jest.fn(async () => ({ stockOk: true }));
    await sharedPreview("t", "INVID", input, task);
    const later = Date.now() + SHARED_PREVIEW_MS + 1;
    jest.spyOn(Date, "now").mockReturnValue(later);
    await sharedPreview("t", "INVID", input, task);
    expect(task).toHaveBeenCalledTimes(2);
    forgetSharedPreviews("t", "INVID");
    await sharedPreview("t", "INVID", input, task);
    expect(task).toHaveBeenCalledTimes(3);
  });
});
