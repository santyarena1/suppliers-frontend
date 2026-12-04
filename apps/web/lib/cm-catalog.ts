"use client";

import { useEffect, useState } from "react";
import api, { searchApi, type ProductDTO, type Provider } from "./api";

/** Stock de un distribuidor según el catálogo de Cooler Master Argentina. */
export interface CmAvailability {
  stock?: string;
  incoming?: boolean;
  stockAsOf?: string;
  estimatedAvailableDate?: string;
  stockDateUnconfirmed?: boolean;
}

export type CmDistributorId = "air" | "elit" | "nb";

export interface CmProduct {
  pn: string;
  model: string;
  subtitle?: string;
  category: string;
  group?: string;
  family?: string;
  isNew?: boolean;
  availability: Partial<Record<CmDistributorId, CmAvailability>>;
  description?: string;
  specs?: string[];
  technical?: { label: string; value: string }[];
  official?: string;
  sheet?: string;
  video?: string;
}

export interface CmCatalog {
  edition: string;
  stockUpdatedAt: string;
  distributors: { id: CmDistributorId; name: string; stockAsOf?: string }[];
  categories: string[];
  products: CmProduct[];
}

/** Proveedor de NODO que corresponde a cada distribuidor del catálogo. */
export const CM_PROVIDER: Record<CmDistributorId, Provider> = { air: "AIR", elit: "ELIT", nb: "NEW_BYTES" };

export const cmCatalogApi = {
  enabled: () => api.get<{ enabled: boolean }>("/cm-catalog/enabled"),
  get: () => api.get<CmCatalog>("/cm-catalog"),
};

let cache: boolean | null = null;
let inflight: Promise<boolean> | null = null;

/** Fail-closed: el ítem del menú aparece solo si el backend dice que sí. */
export function useCmCatalogEnabled(): boolean {
  const [enabled, setEnabled] = useState(cache === true);
  useEffect(() => {
    let alive = true;
    if (cache === null && !inflight) {
      inflight = cmCatalogApi
        .enabled()
        .then((res) => (cache = Boolean(res.data?.enabled)))
        .catch(() => (cache = false));
    }
    (cache !== null ? Promise.resolve(cache) : inflight!).then((v) => alive && setEnabled(v));
    return () => {
      alive = false;
    };
  }, []);
  return enabled;
}

/** Solo letras y números, en mayúscula: así se comparan los códigos de fábrica. */
export function normPn(value: string | null | undefined): string {
  return (value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/**
 * Productos Cooler Master que NODO tiene de Air, Elit y New Bytes, indexados
 * por código de fábrica normalizado. Sirve para sumar foto, precio y stock de
 * hoy a cada ficha del catálogo.
 */
export async function loadNodoCoolerMaster(): Promise<ProductDTO[]> {
  const providers = Object.values(CM_PROVIDER);
  const all: ProductDTO[] = [];
  await Promise.all(
    providers.map(async (provider) => {
      for (let skip = 0; skip < 1200; skip += 200) {
        try {
          const res = await searchApi.catalog(provider, { q: "cooler master", skip, take: 200, includeOutOfStock: true });
          const items = res.data?.items ?? [];
          all.push(...items);
          if (items.length < 200 || skip + items.length >= (res.data?.total ?? 0)) break;
        } catch {
          break;
        }
      }
    })
  );
  return all;
}

/** Busca el producto de NODO de un distribuidor que corresponde a un código de fábrica. */
export function matchNodo(products: ProductDTO[], pn: string, provider: Provider): ProductDTO | null {
  const target = normPn(pn);
  if (target.length < 5) return null;
  const mine = products.filter((p) => p.provider === provider);
  return (
    mine.find((p) => normPn(p.partNumber) === target || normPn(p.sku) === target) ??
    mine.find((p) => normPn(p.name).includes(target) || normPn(p.partNumber).includes(target)) ??
    null
  );
}
