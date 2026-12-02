/**
 * Distribuidores que publican su catálogo en un JSON abierto (sin usuario) y
 * toman los pedidos por WhatsApp. NODO copia ese catálogo como lista base de un
 * proveedor por lista (`LIST_*`) y cada comercio pone sus descuentos.
 *
 * Arrancan ocultos: solo los ven las organizaciones habilitadas en
 * Administración o las que canjean un código del distribuidor.
 */
export interface FeedSeller {
  name: string;
  /** Número para wa.me: sin + ni espacios. */
  phone: string;
}

export interface FeedSupplierConfig {
  providerKey: string;
  name: string;
  /** Catálogo mayorista: `{ actualizado, productos: [...] }`. */
  catalogUrl: string;
  /** Base para las fotos relativas (`fotos/SKU.jpg`). */
  assetBase: string;
  /** Página pública del distribuidor. */
  siteUrl: string;
  sellers: FeedSeller[];
  /** Código de acceso inicial (variable de entorno), para la primera organización. */
  initialCodeEnv: string;
}

export const FEED_SUPPLIERS: FeedSupplierConfig[] = [
  {
    providerKey: "LIST_DEERTECH",
    name: "Deertech",
    catalogUrl: "https://deertech-precios.deertech.workers.dev/api/catalogo",
    assetBase: "https://deertech-precios.deertech.workers.dev/",
    siteUrl: "https://deertech-precios.deertech.workers.dev/",
    // Los mismos vendedores que ofrece la lista de Deertech.
    sellers: [
      { name: "Diego", phone: "5491153339946" },
      { name: "Ariel", phone: "5491176133330" },
      { name: "Eugenio", phone: "5491156930657" },
      { name: "Tano", phone: "5491130708447" },
    ],
    initialCodeEnv: "DEERTECH_ACCESS_CODE",
  },
];

export function feedSupplierFor(providerKey: string): FeedSupplierConfig | undefined {
  return FEED_SUPPLIERS.find((f) => f.providerKey === providerKey);
}
