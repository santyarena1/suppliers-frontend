import { CatalogSnapshotService } from "./catalog-snapshot.service";
import type { CatalogSnapshot } from "./catalog-row";

const TENANT = "t-1";

function snapshotNamed(label: string): CatalogSnapshot {
  return { tenantId: TENANT, builtAt: new Date(), rows: [{ label }] as never, providers: new Map() };
}

/** El servicio con el armado reemplazado: cada llamada devuelve una foto nueva, numerada. */
function setup() {
  const service = new CatalogSnapshotService({} as never, {} as never, {} as never, {} as never, {} as never);
  let builds = 0;
  let release: (() => void) | null = null;
  let hold = false;
  // build() llena el cache al terminar; como se reemplaza, se replica eso mismo.
  jest.spyOn(service as unknown as { build: (t: string) => Promise<CatalogSnapshot> }, "build").mockImplementation(async (tenantId: string) => {
    builds += 1;
    const label = `foto-${builds}`;
    const started = Date.now();
    if (hold) await new Promise<void>((resolve) => (release = resolve));
    const snapshot = snapshotNamed(label);
    const internals = service as unknown as {
      cache: Map<string, { at: number; snapshot: CatalogSnapshot; stale: boolean }>;
      invalidatedAt: Map<string, number>;
    };
    const stale = (internals.invalidatedAt.get(tenantId) ?? 0) >= started;
    internals.cache.set(tenantId, { at: Date.now(), snapshot, stale });
    return snapshot;
  });
  return {
    service,
    builds: () => builds,
    holdBuilds: () => (hold = true),
    releaseBuild: () => {
      hold = false;
      release?.();
    },
  };
}

const labelOf = (s: CatalogSnapshot) => (s.rows[0] as unknown as { label: string }).label;
const flush = () => new Promise((resolve) => setImmediate(resolve));

describe("CatalogSnapshotService: buscar no espera el armado", () => {
  afterEach(() => jest.useRealTimers());

  it("dentro del minuto reusa la foto sin rearmar", async () => {
    const { service, builds } = setup();
    await service.get(TENANT);
    await service.get(TENANT, { allowStale: true });
    await service.get(TENANT);
    expect(builds()).toBe(1);
  });

  it("vencida: la búsqueda recibe la anterior al instante y la nueva se arma por atrás", async () => {
    jest.useFakeTimers({ doNotFake: ["setImmediate", "nextTick"] });
    const { service, builds, holdBuilds, releaseBuild } = setup();
    await service.get(TENANT);
    jest.advanceTimersByTime(2 * 60_000);

    holdBuilds();
    const served = await service.get(TENANT, { allowStale: true });
    expect(labelOf(served)).toBe("foto-1");
    expect(builds()).toBe(2);

    releaseBuild();
    await flush();
    expect(labelOf(await service.get(TENANT, { allowStale: true }))).toBe("foto-2");
  });

  it("invalidada: la búsqueda usa la anterior, el carrito espera la nueva", async () => {
    const { service } = setup();
    await service.get(TENANT);
    service.invalidate(TENANT);

    expect(labelOf(await service.get(TENANT, { allowStale: true }))).toBe("foto-1");
    await flush();
    service.invalidate(TENANT);
    const strict = await service.get(TENANT);
    expect(labelOf(strict)).not.toBe("foto-1");
  });

  it("más vieja que 15 min: también la búsqueda espera la foto nueva", async () => {
    jest.useFakeTimers({ doNotFake: ["setImmediate", "nextTick"] });
    const { service } = setup();
    await service.get(TENANT);
    jest.advanceTimersByTime(16 * 60_000);
    expect(labelOf(await service.get(TENANT, { allowStale: true }))).toBe("foto-2");
  });

  it("un cambio durante el armado deja la foto nueva marcada para rearmar", async () => {
    const { service, holdBuilds, releaseBuild, builds } = setup();
    holdBuilds();
    const first = service.get(TENANT);
    await flush();
    service.invalidate(TENANT);
    releaseBuild();
    await first;
    await service.get(TENANT);
    expect(builds()).toBe(2);
  });

  it("warm: arma por atrás solo si el comercio usó la API hace poco y la foto tiene más de 5 min", async () => {
    jest.useFakeTimers({ doNotFake: ["setImmediate", "nextTick"] });
    const { service, builds } = setup();
    expect(service.warm(TENANT)).toBe(false);

    await service.get(TENANT);
    expect(service.warm(TENANT)).toBe(false);

    jest.advanceTimersByTime(6 * 60_000);
    expect(service.warm(TENANT)).toBe(true);
    await flush();
    expect(builds()).toBe(2);

    jest.advanceTimersByTime(4 * 60 * 60_000);
    expect(service.warm(TENANT)).toBe(false);
  });

  it("si el armado por atrás falla, la búsqueda sigue con la foto anterior", async () => {
    jest.useFakeTimers({ doNotFake: ["setImmediate", "nextTick"] });
    const { service } = setup();
    await service.get(TENANT);
    jest.advanceTimersByTime(2 * 60_000);
    const internals = service as unknown as { build: jest.Mock };
    internals.build.mockRejectedValueOnce(new Error("base caída"));
    expect(labelOf(await service.get(TENANT, { allowStale: true }))).toBe("foto-1");
    await flush();
    expect(labelOf(await service.get(TENANT, { allowStale: true }))).toBe("foto-1");
  });
});
