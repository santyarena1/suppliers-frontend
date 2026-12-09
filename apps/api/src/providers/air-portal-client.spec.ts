import axios, { AxiosError } from "axios";
import { AirPortalClient, isTransientNetworkError } from "./air-portal-client";

jest.mock("axios", () => {
  const actual = jest.requireActual("axios");
  return { ...actual, __esModule: true, default: { ...actual.default, request: jest.fn(), isAxiosError: actual.isAxiosError } };
});

const request = axios.request as unknown as jest.Mock;
const hangUp = () => new AxiosError("socket hang up", "ECONNRESET");

describe("AirPortalClient: reintento ante cortes de Air", () => {
  beforeEach(() => {
    request.mockReset();
    jest.spyOn(global, "setTimeout").mockImplementation(((fn: () => void) => { fn(); return 0; }) as never);
  });
  afterEach(() => jest.restoreAllMocks());

  it("reconoce un corte de red, pero no una respuesta con error", () => {
    expect(isTransientNetworkError(hangUp())).toBe(true);
    const withResponse = new AxiosError("bad", "ERR_BAD_RESPONSE", undefined, undefined, { status: 500 } as never);
    expect(isTransientNetworkError(withResponse)).toBe(false);
    expect(isTransientNetworkError(new Error("socket hang up"))).toBe(false);
  });

  it("set_prefer se reintenta si Air corta la conexión", async () => {
    request.mockRejectedValueOnce(hangUp()).mockResolvedValueOnce({ status: 200, data: "OK" });
    await new AirPortalClient("c=1").setPrefer("vendedor", "16", "123");
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("después de 3 cortes seguidos avisa el error", async () => {
    request.mockRejectedValue(hangUp());
    await expect(new AirPortalClient("c=1").setPrefer("sucursal", "SUC06", "123")).rejects.toThrow(/set_prefer falló: socket hang up/);
    expect(request).toHaveBeenCalledTimes(3);
  });

  it("add_item y send_pedido NO se reintentan (podrían duplicar)", async () => {
    request.mockRejectedValue(hangUp());
    await expect(new AirPortalClient("c=1").addItem("49945", 6, "123")).rejects.toThrow();
    expect(request).toHaveBeenCalledTimes(1);
    request.mockClear();
    await expect(new AirPortalClient("c=1").sendPedido("123")).rejects.toThrow();
    expect(request).toHaveBeenCalledTimes(1);
  });
});
