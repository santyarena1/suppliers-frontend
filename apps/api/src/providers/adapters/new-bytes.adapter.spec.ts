import axios from "axios";
import { BadGatewayException, BadRequestException } from "@nestjs/common";
import { NewBytesApiClient } from "../new-bytes-client";
import { NewBytesAdapter } from "./new-bytes.adapter";

const CREDS = { user: "nb", password: "x", token: "tok" };
const ROW = { id: 111, title: "Mouse", price: { value: 10, finalPrice: 12.1, iva: 21 } };

describe("NewBytesAdapter.syncAll", () => {
  beforeEach(() => {
    jest.spyOn(global, "setTimeout").mockImplementation(((fn: () => void) => {
      fn();
      return 0;
    }) as never);
  });
  afterEach(() => jest.restoreAllMocks());

  it("si el catálogo se corta reintenta, y no usa la lista CSV", async () => {
    let calls = 0;
    const get = jest.fn(async (path: string) => {
      if (path !== "/") return [];
      if (++calls === 1) throw new BadGatewayException("stream has been aborted");
      return [ROW];
    });
    jest.spyOn(NewBytesApiClient, "login").mockResolvedValue({ get } as never);
    const csv = jest.spyOn(axios, "get");
    const pages: string[] = [];
    await new NewBytesAdapter().syncAll(CREDS, async (items) => void pages.push(...items.map((i) => i.externalId)));
    expect(pages).toEqual(["111"]);
    expect(csv).not.toHaveBeenCalled();
  });

  it("si sigue caído falla sin tocar el catálogo guardado", async () => {
    const get = jest.fn(async () => { throw new BadGatewayException("stream has been aborted"); });
    jest.spyOn(NewBytesApiClient, "login").mockResolvedValue({ get } as never);
    const csv = jest.spyOn(axios, "get");
    const onPage = jest.fn();
    await expect(new NewBytesAdapter().syncAll(CREDS, onPage)).rejects.toThrow("aborted");
    expect(onPage).not.toHaveBeenCalled();
    expect(csv).not.toHaveBeenCalled();
  });

  it("con la clave del portal rechazada usa la lista CSV", async () => {
    jest.spyOn(NewBytesApiClient, "login").mockRejectedValue(new BadRequestException("Usuario o clave de NewBytes incorrectos"));
    const csv = jest.spyOn(axios, "get").mockResolvedValue({ data: "CODIGO;DETALLE\n" });
    await new NewBytesAdapter().syncAll(CREDS, async () => undefined);
    expect(csv).toHaveBeenCalledTimes(1);
  });
});
