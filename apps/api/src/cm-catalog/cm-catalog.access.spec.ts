import { CmCatalogAccessService } from "./cm-catalog.access";
import type { TgsAccessService } from "../tgs/tgs.access";
import type { TenantContext } from "../tenants/tenant-context.service";

const tenant = (over: Partial<TenantContext>) =>
  ({ tenantId: "t", commercialTenantId: "t", tenantName: "Comercio", tenantType: "RETAILER", ...over }) as TenantContext;

describe("CmCatalogAccessService", () => {
  const tgs = { allowedTenantId: jest.fn(async () => "tgs") } as unknown as TgsAccessService;
  const access = new CmCatalogAccessService(tgs);

  it("deja pasar al comercio de testuser1", async () => {
    expect(await access.isAllowed(tenant({ tenantId: "tgs" }))).toBe(true);
  });

  it("deja pasar a testuser, que espeja a testuser1", async () => {
    expect(await access.isAllowed(tenant({ tenantId: "espejo", commercialTenantId: "tgs" }))).toBe(true);
  });

  it("deja pasar a la cuenta de marca Cooler Master", async () => {
    expect(await access.isAllowed(tenant({ tenantType: "BRAND", tenantName: "Cooler Master Argentina" }))).toBe(true);
    expect(await access.isAllowed(tenant({ tenantType: "BRAND", tenantName: "CoolerMaster" }))).toBe(true);
  });

  it("no deja pasar a otros comercios ni a otras marcas", async () => {
    expect(await access.isAllowed(tenant({}))).toBe(false);
    expect(await access.isAllowed(tenant({ tenantName: "Cooler Master Fans" }))).toBe(false);
    expect(await access.isAllowed(tenant({ tenantType: "BRAND", tenantName: "Thermaltake" }))).toBe(false);
    expect(await access.isAllowed(null)).toBe(false);
    await expect(access.assertAllowed(tenant({}))).rejects.toThrow("no está disponible");
  });
});
