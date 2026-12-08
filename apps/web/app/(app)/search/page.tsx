"use client";

import { useState, useCallback, useMemo, useEffect, useRef, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import ProductCard from "@/components/ProductCard";
import PrefsPanel from "@/components/PrefsPanel";
import SearchLanding from "@/components/search/SearchLanding";
import SearchFilterDropdown from "@/components/search/SearchFilterDropdown";
import OutOfSearchNotice from "@/components/search/OutOfSearchNotice";
import SponsoredStrip from "@/components/ads/SponsoredStrip";
import { OfflinePricesHelpButton } from "@/components/OfflinePricesHelp";
import {
  searchApi,
  catalogApi,
  isSearchable,
  ProductDTO,
  Provider,
  productDisplayBrand,
  productDisplayCategory,
  type BrandCount,
  type CategoryCount,
  type CatalogTreeNode,
} from "@/lib/api";
import { useMyProviders } from "@/lib/myProviders";
import { useIsRetailer, usePurchasePolicies } from "@/lib/purchase";
import { purchaseLinePricing, type PriceMode } from "@/lib/purchase-price";
import { displayAmountFromPricing } from "@/lib/display-price";
import { salePresentation, useSellerSession } from "@/lib/sale-price";
import { readSearchDefaults, usePrefs } from "@/lib/prefs";
import { productShipping, useShippingContext } from "@/lib/product-shipping";
import { useIibbRatesEpoch } from "@/lib/iibb-rates";
import { useResults } from "@/lib/results";
import { trackSearch } from "@/lib/history";
import { hasOwnPrice, parsePrice } from "@/lib/format";
import ProviderBadge from "@/components/ProviderBadge";
import { matchesSearchTokens, searchTokens } from "@/lib/catalog-search";
import Link from "next/link";
import { useActiveTourStep } from "@/lib/onboarding";
import {
  Search, Loader2, X, LayoutGrid,
  List, ArrowUpDown, AlertCircle, Package, Filter,
  ChevronDown, ChevronRight, SlidersHorizontal, TrendingDown, Truck,
} from "lucide-react";
import { categoryValueLabel, isTreeValue, TREE_PREFIX, treeDescendants, treeFilterOptions } from "@/lib/catalog-tree";
import { StorefrontOffersPrompt } from "@/components/storefront/StorefrontOffers";

type SortKey = "default" | "price_asc" | "price_desc" | "name_asc" | "name_desc";
type ViewMode = "grid" | "list" | "grouped";
type PriceView = "list" | "offline" | "scheme";

const SHIPPING_CHIP_TITLE =
  "Prendido: el precio suma el envío estimado según tu forma de envío habitual con cada distribuidor. " +
  "Apagado: el envío aparece debajo del precio solo como referencia. Es aproximado: el costo real lo da el distribuidor.";

export default function SearchPageWrapper() {
  return (
    <Suspense fallback={<div className="flex h-full min-h-0 items-center justify-center text-surface-500 text-sm">Cargando…</div>}>
      <SearchPage />
    </Suspense>
  );
}

function SearchPage() {
  const router = useRouter();
  const {
    setResults: persistResults,
    results: storedResults,
    query: storedQuery,
    hydrated,
    getUiState,
    setUiState,
    clearResults,
  } = useResults();
  const searchParams = useSearchParams();
  const initialQ = searchParams?.get("q") || "";
  const initialMarca = searchParams?.get("marca") || "";
  const initialCategoria = searchParams?.get("categoria") || "";
  const [query, setQuery] = useState(initialQ);
  const [brandFilter, setBrandFilter] = useState(initialMarca);
  const [activeQuery, setActiveQuery] = useState("");
  // Solo se puede buscar en los proveedores con los que el comercio está vinculado:
  // del resto no hay catálogo, y ni siquiera tiene por qué saber que existen.
  const { providers: myProviders } = useMyProviders();
  const retailer = useIsRetailer();
  const purchasePolicies = usePurchasePolicies();
  const { withIva, withIibb } = usePrefs();
  const viewingAsSeller = useSellerSession().viewingAsSeller;
  const iibbEpoch = useIibbRatesEpoch();
  const searchable = useMemo(() => myProviders.filter(isSearchable), [myProviders]);
  // Las tiendas de otros comercios (Vender en NODO) entran a la búsqueda inicial
  // según Configuración → Búsqueda; en el filtro Distribuidor se eligen igual.
  const [storefrontsByDefault] = useState(() => readSearchDefaults().storefronts);
  const defaultProviders = useMemo(
    () => (storefrontsByDefault ? searchable : searchable.filter((p) => !p.storefront)),
    [searchable, storefrontsByDefault]
  );
  const outOfSearch = useMemo(
    () => myProviders.filter((p) => p.linked && !p.platformHidden && p.inSearch === false && !p.storefront),
    [myProviders]
  );
  const anyOffline = searchable.some((p) => purchasePolicies[p.provider]?.acceptsOffline);
  const anyScheme = searchable.some((p) => purchasePolicies[p.provider]?.acceptsScheme);
  // La página se monta en el cliente (AuthGuard): leer los defaults acá no
  // desarma la hidratación.
  const [priceView, setPriceView] = useState<PriceView>(() => {
    const d = readSearchDefaults();
    return d.offline ? "offline" : d.scheme ? "scheme" : "list";
  });
  const shippingCtx = useShippingContext();
  // Sin cotización del dólar, un envío en pesos no se puede sumar a un precio en dólares.
  const anyShipping = searchable.some((p) => {
    const est = shippingCtx.estimates[p.provider]?.estimate;
    return Boolean(est?.amount && !est.pickup && (est.currency === "USD" || shippingCtx.arsPerUsd > 0));
  });
  const [includeShipping, setIncludeShipping] = useState(() => readSearchDefaults().shipping);
  const priceMode: PriceMode = retailer && priceView !== "list" ? priceView : "list";
  const [selectedProviders, setSelectedProviders] = useState<Set<Provider>>(new Set());
  const [selectedBrands, setSelectedBrands] = useState<Set<string>>(
    () => (initialMarca.trim() ? new Set([initialMarca.trim()]) : new Set())
  );
  const [selectedCategories, setSelectedCategories] = useState<Set<string>>(
    () => (initialCategoria.trim() ? new Set([initialCategoria.trim()]) : new Set())
  );
  const [catalogBrands, setCatalogBrands] = useState<BrandCount[]>([]);
  const [catalogCategories, setCatalogCategories] = useState<CategoryCount[]>([]);
  /** Árbol de NODO (comercios). Distribuidores y marcas siguen con las categorías de su catálogo. */
  const [treeNodes, setTreeNodes] = useState<CatalogTreeNode[] | null>(null);
  const [touchedFilters, setTouchedFilters] = useState(false);
  const [results, setResults] = useState<ProductDTO[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [searched, setSearched] = useState(false);
  /**
   * Vista de "todas las bajas de precio". Los resultados no vienen de una
   * búsqueda, así que los filtros de marca, categoría y distribuidor se aplican
   * sobre lo que ya está en pantalla en vez de disparar una consulta nueva.
   */
  const [dropsView, setDropsView] = useState(false);
  /** En mobile los filtros/controles viven en un panel que se abre/cierra. */
  const [filtersOpen, setFiltersOpen] = useState(false);
  // El recorrido muestra los filtros: en mobile están plegados, se abren solos.
  const tourStep = useActiveTourStep();
  useEffect(() => {
    if (tourStep === "filters") setFiltersOpen(true);
  }, [tourStep]);
  const [includeOutOfStock, setIncludeOutOfStock] = useState(() => readSearchDefaults().outOfStock);
  const [sortBy, setSortBy] = useState<SortKey>("price_asc");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const scrollRef = useRef<HTMLDivElement>(null);
  const restoredRef = useRef(false);
  const lastUrlKeyRef = useRef<string | null>(null);
  const lastSearchKind = useRef<"search" | "category">("search");

  function searchUrlKey(q: string, marca: string, categoria = "") {
    return `${q.trim()}||${marca.trim()}||${categoria.trim()}`;
  }

  function syncSearchUrl(q: string, marca = brandFilter, opts?: { categoria?: string }) {
    const trimmed = q.trim();
    const marcaTrim = marca.trim();
    const categoriaTrim =
      opts?.categoria !== undefined
        ? opts.categoria.trim()
        : "";
    const params = new URLSearchParams();
    if (trimmed) params.set("q", trimmed);
    if (marcaTrim) params.set("marca", marcaTrim);
    if (categoriaTrim) params.set("categoria", categoriaTrim);
    const next = params.toString() ? `/search?${params.toString()}` : "/search";
    const current = typeof window !== "undefined"
      ? `${window.location.pathname}${window.location.search}`
      : "";
    lastUrlKeyRef.current = searchUrlKey(trimmed, marcaTrim, categoriaTrim);
    if (current !== next) {
      router.replace(next, { scroll: false });
    }
  }

  function productKey(p: ProductDTO) {
    return `${p.provider}::${p.externalId}`;
  }

  function mergeUnique(lists: ProductDTO[][]): ProductDTO[] {
    const seen = new Set<string>();
    const out: ProductDTO[] = [];
    for (const list of lists) {
      for (const p of list) {
        const k = productKey(p);
        if (seen.has(k)) continue;
        seen.add(k);
        out.push(p);
      }
    }
    return out;
  }

  function intersectByKey(a: ProductDTO[], b: ProductDTO[]): ProductDTO[] {
    const keys = new Set(b.map(productKey));
    return a.filter((p) => keys.has(productKey(p)));
  }

  async function fetchByBrands(brands: string[], withZero: boolean, providers?: Provider[]): Promise<ProductDTO[]> {
    if (brands.length === 0) return [];
    const lists = await Promise.all(
      brands.map(async (brand) => {
        const res = await catalogApi.byBrand(brand, 200, { includeOutOfStock: withZero, providers });
        return Array.isArray(res.data) ? res.data : [];
      })
    );
    return mergeUnique(lists);
  }

  async function fetchByCategories(categories: string[], withZero: boolean): Promise<ProductDTO[]> {
    if (categories.length === 0) return [];
    const lists = await Promise.all(
      categories.map(async (category) => {
        const res = await catalogApi.byCategory(category, 120, { includeOutOfStock: withZero });
        return Array.isArray(res.data) ? res.data : [];
      })
    );
    return mergeUnique(lists);
  }

  /** Catálogo de los distribuidores elegidos, sin texto ni marca ni categoría. */
  async function fetchByProviders(providers: string[], withZero: boolean): Promise<ProductDTO[]> {
    if (providers.length === 0) return [];
    const res = await catalogApi.byProvider(providers, 200, { includeOutOfStock: withZero });
    return Array.isArray(res.data) ? res.data : [];
  }

  /** "Ver todas": al menos 100 bajas (última semana; completa con días previos). */
  async function showAllPriceDrops() {
    setError("");
    setLoading(true);
    setQuery("");
    setBrandFilter("");
    setSelectedBrands(new Set());
    setSelectedCategories(new Set());
    setMinPrice("");
    setMaxPrice("");
    setOnlyPriceDrops(false);
    try {
      const res = await catalogApi.priceDrops(100);
      const data = Array.isArray(res.data) ? res.data : [];
      setResults(data);
      setSearched(true);
      setDropsView(true);
      setSortBy("default");
      setActiveQuery("Bajaron de precio");
    } catch {
      setError("No se pudieron traer las bajas de precio.");
    } finally {
      setLoading(false);
    }
  }

  async function handleCategoryClick(category: string, withZero = includeOutOfStock) {
    const nextCats = new Set([category]);
    setSelectedCategories(nextCats);
    setSelectedBrands(new Set());
    setBrandFilter("");
    setQuery("");
    await runSearch("", {
      track: true,
      includeOutOfStock: withZero,
      brand: "",
      brands: new Set(),
      categories: nextCats,
    });
  }

  // Filtros locales sobre resultados (precio / imagen) — no “refinar” por texto
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [hideNoImage, setHideNoImage] = useState(false);
  /** Solo SKUs que bajaron en la última semana (orden por % de descuento). */
  const [onlyPriceDrops, setOnlyPriceDrops] = useState(false);
  const [collapsedProviders, setCollapsedProviders] = useState<Set<string>>(new Set());

  // Calculate price bounds for filter
  const priceBounds = useMemo(() => {
    if (results.length === 0) return { min: 0, max: 0 };
    const prices = results.map((r) => parsePrice(r.price)).filter((n) => n > 0);
    if (!prices.length) return { min: 0, max: 0 };
    return { min: Math.floor(Math.min(...prices)), max: Math.ceil(Math.max(...prices)) };
  }, [results]);

  function applyProviders(next: Set<Provider>) {
    setTouchedFilters(true);
    setSelectedProviders(next);
    if (dropsView) return;
    if (
      query.trim() ||
      selectedBrands.size > 0 ||
      selectedCategories.size > 0 ||
      brandFilter.trim() ||
      next.size > 0
    ) {
      // La selección nueva se pasa explícita: el estado todavía no se actualizó en este render.
      void runSearch(query, {
        track: false,
        brands: selectedBrands,
        categories: selectedCategories,
        brand: brandFilter,
        providers: next,
      });
    }
  }

  function toggleProvider(p: Provider) {
    const next = new Set(selectedProviders);
    next.has(p) ? next.delete(p) : next.add(p);
    applyProviders(next);
  }

  async function runSearch(
    term: string,
    opts?: {
      track?: boolean;
      includeOutOfStock?: boolean;
      brand?: string;
      brands?: Set<string>;
      categories?: Set<string>;
      providers?: Set<Provider>;
    }
  ) {
    const q = term.trim();
    const brandFromOpt = opts?.brand !== undefined ? opts.brand.trim() : brandFilter.trim();
    const brands = new Set(opts?.brands ?? selectedBrands);
    const categories = new Set(opts?.categories ?? selectedCategories);
    if (brandFromOpt) brands.add(brandFromOpt);

    const withZero = opts?.includeOutOfStock ?? includeOutOfStock;
    const chosenProviders = opts?.providers ?? selectedProviders;
    // Alcanza con UNA cosa: texto, marca, categoría o distribuidor. Antes el
    // distribuidor solo no contaba y elegirlo no buscaba nada.
    const onlyProviders =
      !q && brands.size === 0 && categories.size === 0 && chosenProviders.size > 0;
    if (!q && brands.size === 0 && categories.size === 0 && !onlyProviders) return;
    const providerList =
      chosenProviders.size === 0 && !touchedFilters
        ? defaultProviders.map((p) => p.provider)
        : searchable.filter((p) => chosenProviders.has(p.provider)).map((p) => p.provider);
    const brandProviders = providerList.length > 0 && providerList.length < searchable.length ? providerList : undefined;

    const brandList = [...brands];
    const categoryList = [...categories];
    lastSearchKind.current =
      categoryList.length > 0 && brandList.length === 0 && !q ? "category" : "search";

    setError("");
    setLoading(true);
    setSearched(true);
    setDropsView(false);
    setQuery(q);
    setActiveQuery(q || brandList[0] || (categoryList[0] ? categoryValueLabel(treeNodes ?? [], categoryList[0]) : ""));
    const nextBrandFilter = brandFromOpt || (brandList.length > 0 ? brandList[0] : "");
    setBrandFilter(nextBrandFilter);
    if (opts?.brands) setSelectedBrands(brands);
    else if (brandFromOpt && !selectedBrands.has(brandFromOpt)) {
      setSelectedBrands(brands);
    }
    if (opts?.categories) setSelectedCategories(categories);
    setMinPrice("");
    setMaxPrice("");

    try {
      let data: ProductDTO[] = [];
      const qIsBrand =
        Boolean(q) && brandList.some((b) => b.toLowerCase() === q.toLowerCase());
      const distinctQ = Boolean(q) && !qIsBrand;

      if (onlyProviders) {
        data = await fetchByProviders([...chosenProviders], withZero);
      } else if (brandList.length > 0 && categoryList.length > 0) {
        const [brandProducts, catProducts] = await Promise.all([
          fetchByBrands(brandList, withZero, brandProviders),
          fetchByCategories(categoryList, withZero),
        ]);
        data = intersectByKey(brandProducts, catProducts);
        if (distinctQ) {
          const tokens = searchTokens(q);
          data = data.filter((p) => matchesSearchTokens(p, tokens));
        }
      } else if (brandList.length > 0) {
        if (distinctQ && brandList.length === 1) {
          const res = await searchApi.all(q, {
            providers: providerList,
            includeOutOfStock: withZero,
            brand: brandList[0],
          });
          data = res.data;
        } else if (distinctQ) {
          data = await fetchByBrands(brandList, withZero, brandProviders);
          const tokens = searchTokens(q);
          data = data.filter((p) => matchesSearchTokens(p, tokens));
        } else {
          data = await fetchByBrands(brandList, withZero, brandProviders);
        }
      } else if (categoryList.length > 0) {
        data = await fetchByCategories(categoryList, withZero);
        if (distinctQ) {
          const tokens = searchTokens(q);
          data = data.filter((p) => matchesSearchTokens(p, tokens));
        }
      } else {
        const res = await searchApi.all(q, {
          providers: providerList,
          includeOutOfStock: withZero,
        });
        data = res.data;
      }

      if (providerList.length > 0 && providerList.length < searchable.length) {
        const allowed = new Set(providerList);
        data = data.filter((p) => allowed.has(p.provider as Provider));
      }

      setResults(data);
      const persistKey =
        q ||
        (brandList.length ? `marca:${brandList.join(",")}` : "") ||
        (categoryList.length ? `cat:${categoryList.join(",")}` : "");
      persistResults(persistKey, data);
      setUiState({ minPrice: "", maxPrice: "", hideNoImage: false, scrollTop: 0 });
      if (opts?.track !== false) trackSearch(q || brandList[0] || (categoryList[0] ? categoryValueLabel(treeNodes ?? [], categoryList[0]) : ""));
      syncSearchUrl(q, nextBrandFilter, {
        categoria: categoryList.length > 0 ? categoryList[0] : "",
      });
    } catch (err: unknown) {
      const e = err as { response?: { status?: number; data?: { message?: string } }; message?: string };
      setError(e?.response?.data?.message || e?.message || "Error al consultar la API");
      setResults([]);
    } finally {
      setLoading(false);
    }
  }

  async function handleSearch(e?: React.FormEvent) {
    e?.preventDefault();
    await runSearch(query);
  }

  function toggleOutOfStock() {
    const next = !includeOutOfStock;
    setIncludeOutOfStock(next);
    if (!searched) return;
    if (lastSearchKind.current === "category" && selectedCategories.size > 0) {
      void runSearch(query, {
        track: false,
        includeOutOfStock: next,
        brands: selectedBrands,
        categories: selectedCategories,
        brand: brandFilter,
      });
      return;
    }
    if (query.trim() || brandFilter.trim() || selectedBrands.size > 0 || selectedCategories.size > 0) {
      void runSearch(query, {
        track: false,
        includeOutOfStock: next,
        brands: selectedBrands,
        categories: selectedCategories,
        brand: brandFilter,
      });
    }
  }

  function resetToHome() {
    clearResults();
    setQuery("");
    setActiveQuery("");
    setBrandFilter("");
    setResults([]);
    setSearched(false);
    setError("");
    setMinPrice("");
    setMaxPrice("");
    setHideNoImage(false);
    setOnlyPriceDrops(false);
    setDropsView(false);
    setSelectedBrands(new Set());
    setSelectedCategories(new Set());
    setPriceView("list");
    setLoading(false);
    syncSearchUrl("", "", { categoria: "" });
  }

  function restoreFromStore(q: string, r: ProductDTO[]) {
    const ui = getUiState();
    setQuery(q);
    setActiveQuery(q);
    setResults(r);
    setSearched(true);
    setError("");
    if (ui?.sortBy) setSortBy(ui.sortBy);
    if (ui?.viewMode) setViewMode(ui.viewMode);
    if (typeof ui?.minPrice === "string") setMinPrice(ui.minPrice);
    if (typeof ui?.maxPrice === "string") setMaxPrice(ui.maxPrice);
    if (typeof ui?.hideNoImage === "boolean") setHideNoImage(ui.hideNoImage);
    if (typeof ui?.includeOutOfStock === "boolean") setIncludeOutOfStock(ui.includeOutOfStock);
    syncSearchUrl(q, brandFilter, {
      categoria: selectedCategories.size === 1 ? [...selectedCategories][0] : "",
    });
    requestAnimationFrame(() => {
      const top = ui?.scrollTop ?? 0;
      if (scrollRef.current && top > 0) {
        scrollRef.current.scrollTop = top;
      }
    });
  }

  // Apply in-results filters + sort (sin facetas de marca/categoría ni refineText)
  const filtered = useMemo(() => {
    void iibbEpoch;
    const sortPrice = (p: ProductDTO) => {
      // Modo vendedor: se ordena por el precio que se ve, el de venta.
      const present = salePresentation(p, { viewingAsSeller }, withIva);
      if (present.mode === "sale") return present.saleUsd ?? Number.POSITIVE_INFINITY;
      const pricing = purchaseLinePricing(p, purchasePolicies[p.provider], priceMode);
      return displayAmountFromPricing(
        pricing,
        {
          withIva,
          withIibb: withIibb && pricing.mode !== "offline",
          provider: p.provider,
        }
      ).unitDisplayUsd + (includeShipping ? (productShipping(p, shippingCtx)?.perUnitUsd ?? 0) : 0);
    };
    let arr = results;
    if (dropsView) {
      if (selectedProviders.size > 0) {
        arr = arr.filter((p) => selectedProviders.has(p.provider as Provider));
      }
      if (selectedBrands.size > 0) {
        const wanted = [...selectedBrands].map((b) => b.toLowerCase());
        arr = arr.filter((p) => {
          const brand = (productDisplayBrand(p) || "").toLowerCase();
          return brand ? wanted.some((w) => brand.includes(w) || w.includes(brand)) : false;
        });
      }
      if (selectedCategories.size > 0) {
        const treeWanted = treeNodes ? [...selectedCategories].filter(isTreeValue) : [];
        if (treeWanted.length > 0) {
          const codes = new Set(treeWanted.flatMap((v) => [...treeDescendants(treeNodes!, v.slice(TREE_PREFIX.length))]));
          arr = arr.filter((p) => Boolean(p.treeCode && codes.has(p.treeCode)));
        } else {
          const wanted = [...selectedCategories].map((c) => c.toLowerCase());
          arr = arr.filter((p) => {
            const cat = (productDisplayCategory(p) || "").toLowerCase();
            return cat ? wanted.some((w) => cat.includes(w) || w.includes(cat)) : false;
          });
        }
      }
    }
    if (hideNoImage) arr = arr.filter((p) => !!p.imageUrl);
    if (onlyPriceDrops) {
      arr = arr.filter((p) => (p.priceDropPercent ?? 0) > 0);
    }
    if (minPrice) {
      const m = parseFloat(minPrice);
      if (!isNaN(m)) arr = arr.filter((p) => parsePrice(p.price) >= m);
    }
    if (maxPrice) {
      const m = parseFloat(maxPrice);
      if (!isNaN(m)) arr = arr.filter((p) => parsePrice(p.price) <= m);
    }
    // “Bajaron de precio”: siempre por % de descuento. En “Ver todas” (dropsView)
    // el defecto también es %; el usuario puede cambiar a precio/nombre.
    // Sin precio ordena como 0 y queda primero en Precio ↑. Van al final en cualquier orden.
    const unpricedLast =
      (cmp: (a: ProductDTO, b: ProductDTO) => number) => (a: ProductDTO, b: ProductDTO) => {
        const au = !hasOwnPrice(a);
        const bu = !hasOwnPrice(b);
        if (au !== bu) return au ? 1 : -1;
        return cmp(a, b);
      };
    if (onlyPriceDrops || (dropsView && sortBy === "default")) {
      arr = [...arr].sort(unpricedLast((a, b) => (b.priceDropPercent ?? 0) - (a.priceDropPercent ?? 0)));
    } else if (sortBy === "price_asc") {
      arr = [...arr].sort(unpricedLast((a, b) => sortPrice(a) - sortPrice(b)));
    } else if (sortBy === "price_desc") {
      arr = [...arr].sort(unpricedLast((a, b) => sortPrice(b) - sortPrice(a)));
    } else if (sortBy === "name_asc") {
      arr = [...arr].sort(unpricedLast((a, b) => (a.name || "").localeCompare(b.name || "")));
    } else if (sortBy === "name_desc") {
      arr = [...arr].sort(unpricedLast((a, b) => (b.name || "").localeCompare(a.name || "")));
    }
    return arr;
  }, [
    results, hideNoImage, onlyPriceDrops, minPrice, maxPrice, sortBy, priceMode,
    purchasePolicies, withIva, withIibb, iibbEpoch, includeShipping, shippingCtx,
    dropsView, selectedProviders, selectedBrands, selectedCategories, treeNodes, viewingAsSeller,
  ]);

  function toggleBrand(brand: string) {
    const next = new Set(selectedBrands);
    next.has(brand) ? next.delete(brand) : next.add(brand);
    setSelectedBrands(next);
    const nextFilter = next.size > 0 ? (next.has(brandFilter) ? brandFilter : [...next][0]) : "";
    setBrandFilter(nextFilter);
    // En la vista de bajas el filtro es local: no se vuelve a consultar.
    if (dropsView) return;
    if (query.trim() || next.size > 0 || selectedCategories.size > 0) {
      void runSearch(query, {
        track: false,
        brands: next,
        categories: selectedCategories,
        brand: nextFilter,
      });
    } else if (searched) {
      resetToHome();
    }
  }

  function toggleCategory(category: string) {
    const next = new Set(selectedCategories);
    next.has(category) ? next.delete(category) : next.add(category);
    setSelectedCategories(next);
    if (dropsView) return;
    if (query.trim() || selectedBrands.size > 0 || next.size > 0) {
      void runSearch(query, {
        track: false,
        brands: selectedBrands,
        categories: next,
        brand: brandFilter,
      });
    } else if (searched) {
      resetToHome();
    }
  }

  const providerCounts = useMemo(() => {
    const c: Record<string, number> = {};
    filtered.forEach((p) => { c[p.provider] = (c[p.provider] || 0) + 1; });
    return c;
  }, [filtered]);

  const groupedByProvider = useMemo(() => {
    const m: Record<string, ProductDTO[]> = {};
    filtered.forEach((p) => {
      if (!m[p.provider]) m[p.provider] = [];
      m[p.provider].push(p);
    });
    return m;
  }, [filtered]);

  function toggleProviderCollapse(p: string) {
    setCollapsedProviders((prev) => {
      const next = new Set(prev);
      next.has(p) ? next.delete(p) : next.add(p);
      return next;
    });
  }

  useEffect(() => { setCollapsedProviders(new Set()); }, [activeQuery]);

  // Catálogo de marcas/categorías para filtros generales (antes de tener resultados)
  useEffect(() => {
    let cancelled = false;
    Promise.all([catalogApi.brands(), catalogApi.categories(), catalogApi.tree().catch(() => null)])
      .then(([brandsRes, catsRes, treeRes]) => {
        if (cancelled) return;
        setCatalogBrands(Array.isArray(brandsRes.data) ? brandsRes.data : []);
        setCatalogCategories(Array.isArray(catsRes.data) ? catsRes.data : []);
        const tree = treeRes?.data;
        setTreeNodes(tree?.enabled && Array.isArray(tree.nodes) ? tree.nodes : null);
      })
      .catch(() => {
        /* vacío: el panel muestra mensaje */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Al entrar, todos los proveedores del comercio están seleccionados. Si la lista
  // llega después, se completa sola; si ya tocaste los filtros, no se pisa.
  useEffect(() => {
    if (touchedFilters || defaultProviders.length === 0) return;
    setSelectedProviders(new Set(defaultProviders.map((p) => p.provider)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultProviders.length, touchedFilters]);

  // Si la URL pedía buscar y los proveedores todavía no habían llegado, la
  // primera corrida sale vacía. Cuando aparece el listado, se reintenta una vez.
  useEffect(() => {
    if (!hydrated || !restoredRef.current) return;
    if (searchable.length === 0 || loading) return;
    const urlQ = initialQ.trim();
    const urlMarca = initialMarca.trim();
    const urlCategoria = initialCategoria.trim();
    if (!urlQ && !urlMarca && !urlCategoria) return;
    if (results.length > 0 || !searched) return;
    void runSearch(urlQ, {
      track: false,
      brand: urlMarca || undefined,
      brands: urlMarca ? new Set([urlMarca]) : new Set(),
      categories: urlCategoria ? new Set([urlCategoria]) : new Set(),
      providers: new Set(defaultProviders.map((p) => p.provider)),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchable.length, hydrated]);

  // Restaurar la última búsqueda al volver (producto → atrás, o /search sin q).
  useEffect(() => {
    if (!hydrated || restoredRef.current) return;
    restoredRef.current = true;

    const urlQ = initialQ.trim();
    const urlMarca = initialMarca.trim();
    const urlCategoria = initialCategoria.trim();
    const cachedQ = storedQuery.trim();
    const sameAsCache =
      !urlMarca &&
      !urlCategoria &&
      !!urlQ &&
      !!cachedQ &&
      urlQ.toLowerCase() === cachedQ.toLowerCase() &&
      storedResults.length > 0;

    if (urlCategoria) {
      lastUrlKeyRef.current = searchUrlKey(urlQ, urlMarca, urlCategoria);
      setSelectedCategories(new Set([urlCategoria]));
      if (urlMarca) setSelectedBrands(new Set([urlMarca]));
      void runSearch(urlQ, {
        track: false,
        brand: urlMarca,
        brands: urlMarca ? new Set([urlMarca]) : new Set(),
        categories: new Set([urlCategoria]),
      });
      return;
    }

    if (sameAsCache || (!urlQ && !urlMarca && cachedQ && storedResults.length > 0)) {
      restoreFromStore(urlQ || cachedQ, storedResults);
      return;
    }

    lastUrlKeyRef.current = searchUrlKey(urlQ, urlMarca);
    if (urlMarca) {
      setBrandFilter(urlMarca);
      setSelectedBrands(new Set([urlMarca]));
    }
    if (urlQ || urlMarca) {
      void runSearch(urlQ, {
        track: false,
        brand: urlMarca || undefined,
        brands: urlMarca ? new Set([urlMarca]) : new Set(),
        categories: new Set(),
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  // Si cambia ?q= desde afuera (home, link) y no es un sync nuestro, buscar de nuevo.
  // Si ?q= queda vacío (sidebar → Búsqueda / clear), volver al landing.
  useEffect(() => {
    if (!hydrated || !restoredRef.current) return;
    const urlQ = initialQ.trim();
    const urlMarca = initialMarca.trim();
    const urlCategoria = initialCategoria.trim();
    const key = searchUrlKey(urlQ, urlMarca, urlCategoria);
    if (key === (lastUrlKeyRef.current ?? "")) return;
    lastUrlKeyRef.current = key;
    setBrandFilter(urlMarca);
    if (urlMarca) setSelectedBrands(new Set([urlMarca]));
    else setSelectedBrands(new Set());
    if (urlCategoria) setSelectedCategories(new Set([urlCategoria]));
    else setSelectedCategories(new Set());
    if (!urlQ && !urlMarca && !urlCategoria) {
      setQuery("");
      setActiveQuery("");
      setResults([]);
      setSearched(false);
      setError("");
      setMinPrice("");
      setMaxPrice("");
      setHideNoImage(false);
      setSelectedBrands(new Set());
      setSelectedCategories(new Set());
      return;
    }
    void runSearch(urlQ, {
      track: false,
      brand: urlMarca || "",
      brands: urlMarca ? new Set([urlMarca]) : new Set(),
      categories: urlCategoria ? new Set([urlCategoria]) : new Set(),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQ, initialMarca, initialCategoria]);

  // Si el sidebar limpia el store estando en /search, salir a landing.
  useEffect(() => {
    if (!hydrated || !restoredRef.current) return;
    if (storedQuery || storedResults.length > 0) return;
    if (!searched && results.length === 0) return;
    const urlQ = initialQ.trim();
    const urlMarca = initialMarca.trim();
    const urlCategoria = initialCategoria.trim();
    if (urlQ || urlMarca || urlCategoria) return;
    setQuery("");
    setActiveQuery("");
    setResults([]);
    setSearched(false);
    setError("");
    setMinPrice("");
    setMaxPrice("");
    setHideNoImage(false);
    setSelectedBrands(new Set());
    setSelectedCategories(new Set());
    lastUrlKeyRef.current = "";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, storedQuery, storedResults.length]);

  // Persistir filtros / vista / scroll mientras hay una búsqueda activa.
  useEffect(() => {
    if (!searched) return;
    setUiState({
      sortBy,
      viewMode,
      minPrice,
      maxPrice,
      hideNoImage,
      includeOutOfStock,
    });
  }, [searched, sortBy, viewMode, minPrice, maxPrice, hideNoImage, includeOutOfStock, setUiState]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !searched) return;
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        setUiState({ scrollTop: el.scrollTop });
        ticking = false;
      });
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [searched, setUiState]);

  const hasInResultsFilter = Boolean(minPrice || maxPrice || hideNoImage || onlyPriceDrops);
  const canSearch =
    Boolean(query.trim() || brandFilter.trim() || selectedBrands.size > 0 || selectedCategories.size > 0);

  const activeFilterCount =
    selectedBrands.size +
    selectedCategories.size +
    (selectedProviders.size !== defaultProviders.length ? 1 : 0) +
    (includeOutOfStock ? 1 : 0) +
    (priceView !== "list" ? 1 : 0) +
    (hideNoImage ? 1 : 0) +
    (onlyPriceDrops ? 1 : 0) +
    (minPrice || maxPrice ? 1 : 0);

  const categoryOptions = useMemo(
    () =>
      treeNodes
        ? treeFilterOptions(treeNodes)
        : catalogCategories.map((c) => ({
            value: c.category,
            label: c.category,
            count: c.count,
          })),
    [catalogCategories, treeNodes]
  );

  const brandOptions = useMemo(
    () =>
      catalogBrands.map((b) => ({
        value: b.brand,
        label: b.brand,
        count: b.count,
      })),
    [catalogBrands]
  );

  /**
   * No hay nada pedido: ni texto, ni marca, ni categoría, ni distribuidor.
   * En ese caso se muestra la portada de búsqueda aunque haya resultados
   * viejos restaurados de la sesión anterior.
   */
  const nothingAsked =
    !dropsView &&
    !query.trim() &&
    !brandFilter.trim() &&
    selectedBrands.size === 0 &&
    selectedCategories.size === 0 &&
    selectedProviders.size === 0;

  const distributorOptions = useMemo(
    () =>
      searchable.map((p) => ({
        value: p.provider,
        // Cada local que vende en NODO aparece como un proveedor más, marcado.
        label: p.storefront ? `${p.name || p.provider} · Local` : p.name || p.provider,
      })),
    [searchable]
  );

  return (
    <>
          {/* Top bar — búsqueda siempre visible; controles secundarios en md+ */}
          <header className="flex-shrink-0 border-b border-surface-800 bg-surface-950 px-3 py-2.5 sm:px-6 sm:py-3.5 flex items-center gap-2 sm:gap-3">
            <form onSubmit={handleSearch} className="flex-1 min-w-0 flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-surface-500 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={brandFilter ? `Productos de ${brandFilter}…` : "Buscar producto..."}
                  data-tour="search-input"
                  className="w-full bg-surface-800 border border-surface-700 rounded-lg pl-9 pr-8 py-2 text-sm text-white placeholder-surface-500 focus:outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500/20 transition-all"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      if (searched) resetToHome();
                      else setQuery("");
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-surface-500 hover:text-surface-300"
                    title={searched ? "Volver al inicio" : "Limpiar"}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={loading || !canSearch}
                className="flex items-center gap-1.5 bg-brand-600 hover:bg-brand-500 disabled:opacity-40 text-white text-sm font-medium rounded-lg px-3 sm:px-4 py-2 transition-all flex-shrink-0"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                <span className="hidden sm:inline">Buscar</span>
              </button>
              {/* Mobile: abrir panel de filtros */}
              <button
                type="button"
                onClick={() => setFiltersOpen((v) => !v)}
                className={`md:hidden relative flex items-center justify-center rounded-lg border px-3 py-2 transition-all flex-shrink-0 ${
                  filtersOpen || activeFilterCount > 0
                    ? "border-brand-500 text-brand-400 bg-brand-600/10"
                    : "border-surface-700 text-surface-400 hover:text-surface-200"
                }`}
                aria-expanded={filtersOpen}
                aria-label="Filtros"
                title="Filtros"
              >
                <SlidersHorizontal className="w-4 h-4" />
                {activeFilterCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[1.1rem] h-[1.1rem] px-1 rounded-full bg-brand-500 text-[10px] font-bold text-white flex items-center justify-center tabular-nums">
                    {activeFilterCount > 9 ? "9+" : activeFilterCount}
                  </span>
                )}
              </button>
            </form>

            <div className="hidden md:flex items-center gap-2 ml-auto flex-shrink-0">
              {retailer && !viewingAsSeller && (
                <span className="flex items-center gap-1">
                  {anyShipping ? (
                    <button
                      type="button"
                      onClick={() => setIncludeShipping((v) => !v)}
                      className={`flex items-center gap-1.5 text-xs font-medium px-3 py-2 rounded-lg border transition-all ${
                        includeShipping
                          ? "border-sky-500 text-sky-300 bg-sky-500/10"
                          : "border-surface-700 text-surface-400 hover:text-surface-200"
                      }`}
                      title={SHIPPING_CHIP_TITLE}
                    >
                      <Truck className="w-3.5 h-3.5" />
                      Incluir envío
                    </button>
                  ) : (
                    <Link
                      href="/proveedores"
                      className={`flex items-center gap-1.5 text-xs font-medium px-3 py-2 rounded-lg border transition-all border-surface-700 text-surface-400 hover:text-surface-200`}
                      title="Cargá tus formas de envío en Proveedores → el distribuidor → Configuración"
                    >
                      <Truck className="w-3.5 h-3.5" />
                      Envío estimado
                    </Link>
                  )}
                  {anyOffline ? (
                    <button
                      type="button"
                      onClick={() => setPriceView((v) => (v === "offline" ? "list" : "offline"))}
                      className={`flex items-center gap-1.5 text-xs font-medium px-3 py-2 rounded-lg border transition-all ${
                        priceView === "offline"
                          ? "border-amber-500 text-amber-300 bg-amber-500/10"
                          : "border-surface-700 text-surface-400 hover:text-surface-200"
                      }`}
                    >
                      Precios offline
                    </button>
                  ) : (
                    <Link
                      href="/proveedores"
                      className="flex items-center gap-1.5 text-xs font-medium px-3 py-2 rounded-lg border border-amber-500/30 text-amber-200/90 hover:text-white hover:border-amber-400/50"
                      title="Se activa en Proveedores → el distribuidor → Configuración"
                    >
                      Pedido offline
                    </Link>
                  )}
                  {anyScheme && (
                    <button
                      type="button"
                      onClick={() => setPriceView((v) => (v === "scheme" ? "list" : "scheme"))}
                      className={`flex items-center gap-1.5 text-xs font-medium px-3 py-2 rounded-lg border transition-all ${
                        priceView === "scheme"
                          ? "border-violet-500 text-violet-300 bg-violet-500/10"
                          : "border-surface-700 text-surface-400 hover:text-surface-200"
                      }`}
                    >
                      Precios esquema
                    </button>
                  )}
                  <OfflinePricesHelpButton />
                </span>
              )}
              <PrefsPanel />

              <button
                type="button"
                onClick={toggleOutOfStock}
                className={`flex items-center gap-1.5 text-xs font-medium px-3 py-2 rounded-lg border transition-all ${
                  includeOutOfStock
                    ? "border-brand-500 text-brand-400 bg-brand-600/10"
                    : "border-surface-700 text-surface-400 hover:text-surface-200"
                }`}
                title="Por defecto no se listan productos con stock 0"
              >
                Incluir sin stock
              </button>

              <div className="flex border border-surface-700 rounded-lg overflow-hidden">
                {([
                  { mode: "grid" as ViewMode, Icon: LayoutGrid, label: "Tarjetas" },
                  { mode: "list" as ViewMode, Icon: List, label: "Lista compacta" },
                  { mode: "grouped" as ViewMode, Icon: Filter, label: "Por distribuidor" },
                ]).map(({ mode, Icon, label }) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setViewMode(mode)}
                    title={label}
                    aria-label={label}
                    aria-pressed={viewMode === mode}
                    className={`p-2 transition-colors ${viewMode === mode ? "bg-surface-700 text-white" : "text-surface-500 hover:text-surface-300"}`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </button>
                ))}
              </div>
            </div>
          </header>

          {/* Filtros: colapsables en mobile, siempre visibles en md+ */}
          <div
            data-tour="search-filters"
            className={`${filtersOpen ? "block" : "hidden"} md:block flex-shrink-0 border-b border-surface-800 bg-surface-900/80 px-3 sm:px-6 py-2.5`}
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <SearchFilterDropdown
                label="Categoría"
                options={categoryOptions}
                selected={selectedCategories}
                onToggle={toggleCategory}
                onClear={() => {
                  setSelectedCategories(new Set());
                  if (query.trim() || selectedBrands.size > 0) {
                    void runSearch(query, {
                      track: false,
                      brands: selectedBrands,
                      categories: new Set(),
                      brand: brandFilter,
                    });
                  } else if (searched) {
                    resetToHome();
                  }
                }}
                emptyText={
                  searchable.length === 0
                    ? "Conectá un distribuidor para ver categorías"
                    : "Sin categorías en el catálogo"
                }
              />
              <SearchFilterDropdown
                label="Marca"
                options={brandOptions}
                selected={selectedBrands}
                onToggle={toggleBrand}
                onClear={() => {
                  setSelectedBrands(new Set());
                  setBrandFilter("");
                  if (query.trim() || selectedCategories.size > 0) {
                    void runSearch(query, {
                      track: false,
                      brands: new Set(),
                      categories: selectedCategories,
                      brand: "",
                    });
                  } else if (searched) {
                    resetToHome();
                  }
                }}
                emptyText={
                  searchable.length === 0
                    ? "Conectá un distribuidor para ver marcas"
                    : "Sin marcas en el catálogo"
                }
              />
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <SearchFilterDropdown
                    label="Distribuidor"
                    options={distributorOptions}
                    selected={new Set([...selectedProviders])}
                    onToggle={(value) => toggleProvider(value as Provider)}
                    onSelectAll={() => applyProviders(new Set(searchable.map((p) => p.provider)))}
                    onClear={() => applyProviders(new Set())}
                    emptyText="Todavía no estás conectado con ningún distribuidor"
                  />
                </div>
                <OutOfSearchNotice providers={outOfSearch} autoOpen={tourStep == null} />
              </div>
            </div>

            {/* Controles secundarios solo en mobile (en desktop viven en el header / sticky) */}
            <div className="md:hidden mt-2.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={toggleOutOfStock}
                className={`flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg border transition-all ${
                  includeOutOfStock
                    ? "border-brand-500 text-brand-400 bg-brand-600/10"
                    : "border-surface-700 text-surface-400 hover:text-surface-200"
                }`}
                title="Por defecto no se listan productos con stock 0"
              >
                Incluir sin stock
              </button>

              {retailer && !viewingAsSeller && (
                <span className="flex items-center gap-1 flex-wrap">
                  {anyShipping ? (
                    <button
                      type="button"
                      onClick={() => setIncludeShipping((v) => !v)}
                      className={`flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg border transition-all ${
                        includeShipping
                          ? "border-sky-500 text-sky-300 bg-sky-500/10"
                          : "border-surface-700 text-surface-400 hover:text-surface-200"
                      }`}
                      title={SHIPPING_CHIP_TITLE}
                    >
                      <Truck className="w-3.5 h-3.5" />
                      Incluir envío
                    </button>
                  ) : (
                    <Link
                      href="/proveedores"
                      className={`flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg border transition-all border-surface-700 text-surface-400 hover:text-surface-200`}
                      title="Cargá tus formas de envío en Proveedores → el distribuidor → Configuración"
                    >
                      <Truck className="w-3.5 h-3.5" />
                      Envío estimado
                    </Link>
                  )}
                  {anyOffline ? (
                    <button
                      type="button"
                      onClick={() => setPriceView((v) => (v === "offline" ? "list" : "offline"))}
                      className={`flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg border transition-all ${
                        priceView === "offline"
                          ? "border-amber-500 text-amber-300 bg-amber-500/10"
                          : "border-surface-700 text-surface-400 hover:text-surface-200"
                      }`}
                    >
                      Precios offline
                    </button>
                  ) : (
                    <Link
                      href="/proveedores"
                      className="flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg border border-amber-500/30 text-amber-200/90"
                      title="Se activa en Proveedores → el distribuidor → Configuración"
                    >
                      Pedido offline
                    </Link>
                  )}
                  {anyScheme && (
                    <button
                      type="button"
                      onClick={() => setPriceView((v) => (v === "scheme" ? "list" : "scheme"))}
                      className={`flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg border transition-all ${
                        priceView === "scheme"
                          ? "border-violet-500 text-violet-300 bg-violet-500/10"
                          : "border-surface-700 text-surface-400 hover:text-surface-200"
                      }`}
                    >
                      Precios esquema
                    </button>
                  )}
                  <OfflinePricesHelpButton />
                </span>
              )}

              <div className="flex border border-surface-700 rounded-lg overflow-hidden">
                {([
                  { mode: "grid" as ViewMode, Icon: LayoutGrid, label: "Tarjetas" },
                  { mode: "list" as ViewMode, Icon: List, label: "Lista compacta" },
                  { mode: "grouped" as ViewMode, Icon: Filter, label: "Por distribuidor" },
                ]).map(({ mode, Icon, label }) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setViewMode(mode)}
                    title={label}
                    aria-label={label}
                    aria-pressed={viewMode === mode}
                    className={`p-2 transition-colors ${viewMode === mode ? "bg-surface-700 text-white" : "text-surface-500 hover:text-surface-300"}`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </button>
                ))}
              </div>

              <PrefsPanel />

              {/* Rango de precio / imagen en el panel mobile (sticky solo muestra count+sort) */}
              {searched && results.length > 0 && (
                <>
                  <div className="flex items-center gap-1 text-[11px] text-surface-500">
                    <span>USD</span>
                    <input
                      type="number"
                      value={minPrice}
                      onChange={(e) => setMinPrice(e.target.value)}
                      placeholder={priceBounds.min.toString()}
                      className="w-14 bg-surface-800 border border-surface-700 rounded-md px-1.5 py-1.5 text-xs text-white placeholder-surface-600 focus:outline-none focus:border-brand-500 tabular-nums"
                    />
                    <span>—</span>
                    <input
                      type="number"
                      value={maxPrice}
                      onChange={(e) => setMaxPrice(e.target.value)}
                      placeholder={priceBounds.max.toString()}
                      className="w-14 bg-surface-800 border border-surface-700 rounded-md px-1.5 py-1.5 text-xs text-white placeholder-surface-600 focus:outline-none focus:border-brand-500 tabular-nums"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setHideNoImage(!hideNoImage)}
                    className={`text-[11px] font-medium px-2 py-1.5 rounded-md border transition-all ${
                      hideNoImage
                        ? "border-brand-500 bg-brand-600/15 text-brand-400"
                        : "border-surface-700 text-surface-500 hover:text-surface-300"
                    }`}
                  >
                    Con imagen
                  </button>
                  {!dropsView && (
                    <button
                      type="button"
                      onClick={() => setOnlyPriceDrops((v) => !v)}
                      className={`text-[11px] font-medium px-2 py-1.5 rounded-md border transition-all inline-flex items-center gap-1 ${
                        onlyPriceDrops
                          ? "border-emerald-500 bg-emerald-500/15 text-emerald-300"
                          : "border-surface-700 text-surface-500 hover:text-surface-300"
                      }`}
                      title="Solo productos que bajaron en la última semana, ordenados por % de descuento"
                    >
                      <TrendingDown className="w-3 h-3" />
                      Bajaron de precio
                    </button>
                  )}
                </>
              )}

              <button
                type="button"
                onClick={() => setFiltersOpen(false)}
                className="ml-auto text-xs font-medium text-brand-400 hover:text-brand-300 px-2 py-1.5"
              >
                Listo
              </button>
            </div>
          </div>

          {/* Results area */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto">
            {/* Sticky toolbar: mobile compacto; desktop completo */}
            {searched && !loading && hydrated && results.length > 0 && (
              <div className="sticky top-0 z-10 bg-surface-950/95 backdrop-blur-sm border-b border-surface-800 px-3 sm:px-6 py-2 sm:py-2.5">
                {/* Mobile: count + sort (+ limpiar) */}
                <div className="flex md:hidden items-center gap-2 justify-between text-[11px]">
                  <span className="text-surface-500 min-w-0 truncate">
                    <span className="text-surface-200 font-semibold tabular-nums">{filtered.length}</span>
                    {filtered.length !== results.length && (
                      <span className="text-surface-600"> / {results.length}</span>
                    )}
                    {" "}prod.
                  </span>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    {hasInResultsFilter && (
                      <button
                        type="button"
                        onClick={() => {
                          setMinPrice("");
                          setMaxPrice("");
                          setHideNoImage(false);
                          setOnlyPriceDrops(false);
                        }}
                        className="text-surface-500 hover:text-white flex items-center gap-1"
                      >
                        <X className="w-3 h-3" />Limpiar
                      </button>
                    )}
                    <div className="flex items-center gap-1">
                      <ArrowUpDown className="w-3 h-3 text-surface-500" />
                      <select
                        value={onlyPriceDrops ? "default" : sortBy}
                        onChange={(e) => setSortBy(e.target.value as SortKey)}
                        disabled={onlyPriceDrops}
                        className="bg-transparent text-surface-300 focus:outline-none cursor-pointer max-w-[7.5rem] disabled:opacity-50"
                      >
                        <option value="default">Defecto</option>
                        <option value="price_asc">Precio ↑</option>
                        <option value="price_desc">Precio ↓</option>
                        <option value="name_asc">Nombre A-Z</option>
                        <option value="name_desc">Nombre Z-A</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Desktop: toolbar completo */}
                <div className="hidden md:flex items-center gap-3 flex-wrap">
                  <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                    <div className="flex items-center gap-1 text-[11px] text-surface-500">
                      <span>USD</span>
                      <input
                        type="number"
                        value={minPrice}
                        onChange={(e) => setMinPrice(e.target.value)}
                        placeholder={priceBounds.min.toString()}
                        className="w-16 bg-surface-800 border border-surface-700 rounded-md px-2 py-1.5 text-xs text-white placeholder-surface-600 focus:outline-none focus:border-brand-500 tabular-nums"
                      />
                      <span>—</span>
                      <input
                        type="number"
                        value={maxPrice}
                        onChange={(e) => setMaxPrice(e.target.value)}
                        placeholder={priceBounds.max.toString()}
                        className="w-16 bg-surface-800 border border-surface-700 rounded-md px-2 py-1.5 text-xs text-white placeholder-surface-600 focus:outline-none focus:border-brand-500 tabular-nums"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => setHideNoImage(!hideNoImage)}
                      className={`text-[11px] font-medium px-2 py-1.5 rounded-md border transition-all ${
                        hideNoImage
                          ? "border-brand-500 bg-brand-600/15 text-brand-400"
                          : "border-surface-700 text-surface-500 hover:text-surface-300"
                      }`}
                    >
                      Con imagen
                    </button>

                    {!dropsView && (
                      <button
                        type="button"
                        onClick={() => setOnlyPriceDrops((v) => !v)}
                        className={`text-[11px] font-medium px-2 py-1.5 rounded-md border transition-all inline-flex items-center gap-1 ${
                          onlyPriceDrops
                            ? "border-emerald-500 bg-emerald-500/15 text-emerald-300"
                            : "border-surface-700 text-surface-500 hover:text-surface-300"
                        }`}
                        title="Solo productos que bajaron en la última semana, ordenados por % de descuento"
                      >
                        <TrendingDown className="w-3 h-3" />
                        Bajaron de precio
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={toggleOutOfStock}
                      className={`text-[11px] font-medium px-2 py-1.5 rounded-md border transition-all ${
                        includeOutOfStock
                          ? "border-brand-500 bg-brand-600/15 text-brand-400"
                          : "border-surface-700 text-surface-500 hover:text-surface-300"
                      }`}
                      title="Por defecto el catálogo oculta los productos con stock 0"
                    >
                      Incluir sin stock
                    </button>

                    {retailer && !viewingAsSeller && (
                      <span className="flex items-center gap-1">
                        {anyShipping ? (
                          <button
                            type="button"
                            onClick={() => setIncludeShipping((v) => !v)}
                            className={`flex items-center gap-1 text-[11px] font-medium px-2 py-1.5 rounded-md border transition-all ${
                              includeShipping
                                ? "border-sky-500 bg-sky-500/15 text-sky-300"
                                : "border-surface-700 text-surface-500 hover:text-surface-300"
                            }`}
                            title={SHIPPING_CHIP_TITLE}
                          >
                            <Truck className="w-3.5 h-3.5" />
                            Incluir envío
                          </button>
                        ) : (
                          <Link
                            href="/proveedores"
                            className={`flex items-center gap-1 text-[11px] font-medium px-2 py-1.5 rounded-md border transition-all border-surface-700 text-surface-500 hover:text-surface-300`}
                            title="Cargá tus formas de envío en Proveedores → el distribuidor → Configuración"
                          >
                            <Truck className="w-3.5 h-3.5" />
                            Envío estimado
                          </Link>
                        )}
                        {anyOffline ? (
                          <button
                            type="button"
                            onClick={() => setPriceView((v) => (v === "offline" ? "list" : "offline"))}
                            className={`text-[11px] font-medium px-2 py-1.5 rounded-md border transition-all ${
                              priceView === "offline"
                                ? "border-amber-500 bg-amber-500/15 text-amber-300"
                                : "border-surface-700 text-surface-500 hover:text-surface-300"
                            }`}
                          >
                            Precios offline
                          </button>
                        ) : (
                          <Link
                            href="/proveedores"
                            className="text-[11px] font-medium px-2 py-1.5 rounded-md border border-amber-500/30 text-amber-200/90"
                          >
                            Pedido offline
                          </Link>
                        )}
                        {anyScheme && (
                          <button
                            type="button"
                            onClick={() => setPriceView((v) => (v === "scheme" ? "list" : "scheme"))}
                            className={`text-[11px] font-medium px-2 py-1.5 rounded-md border transition-all ${
                              priceView === "scheme"
                                ? "border-violet-500 bg-violet-500/15 text-violet-300"
                                : "border-surface-700 text-surface-500 hover:text-surface-300"
                            }`}
                          >
                            Precios esquema
                          </button>
                        )}
                        <OfflinePricesHelpButton />
                      </span>
                    )}

                    {hasInResultsFilter && (
                      <button
                        type="button"
                        onClick={() => {
                          setMinPrice("");
                          setMaxPrice("");
                          setHideNoImage(false);
                          setOnlyPriceDrops(false);
                        }}
                        className="text-[11px] text-surface-500 hover:text-white flex items-center gap-1"
                      >
                        <X className="w-3 h-3" />Limpiar
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-3 text-[11px]">
                    <span className="text-surface-500">
                      <span className="text-surface-200 font-semibold tabular-nums">{filtered.length}</span>
                      {filtered.length !== results.length && (
                        <span className="text-surface-600"> / {results.length}</span>
                      )}
                      {" "}productos · <span className="text-surface-200 font-semibold">{Object.keys(providerCounts).length}</span> prov.
                    </span>
                    <div className="flex items-center gap-1">
                      <ArrowUpDown className="w-3 h-3 text-surface-500" />
                      <select
                        value={onlyPriceDrops ? "default" : sortBy}
                        onChange={(e) => setSortBy(e.target.value as SortKey)}
                        disabled={onlyPriceDrops}
                        className="bg-transparent text-surface-300 focus:outline-none cursor-pointer disabled:opacity-50"
                      >
                        <option value="default">Defecto</option>
                        <option value="price_asc">Precio ↑</option>
                        <option value="price_desc">Precio ↓</option>
                        <option value="name_asc">Nombre A-Z</option>
                        <option value="name_desc">Nombre Z-A</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="px-3 sm:px-6 py-3 sm:py-5">
              <StorefrontOffersPrompt className="mb-4" />
              {(!hydrated || loading) && (
                <div className="flex flex-col items-center justify-center py-32 gap-3">
                  <div className="w-10 h-10 rounded-full border-2 border-surface-700 border-t-brand-500 animate-spin" />
                  <p className="text-sm text-surface-400">
                    {loading ? "Consultando proveedores..." : "Cargando…"}
                  </p>
                </div>
              )}

              {hydrated && !loading && error && (
                <div className="flex items-start gap-3 bg-red-500/8 border border-red-500/15 rounded-xl p-5 max-w-lg">
                  <AlertCircle className="w-4 h-4 text-red-400 mt-0.5 flex-shrink-0" />
                  <p className="text-sm text-red-300">{error}</p>
                </div>
              )}

              {hydrated && !loading && searched && !nothingAsked && !error && results.length === 0 && (
                <div className="flex flex-col items-center justify-center py-32 gap-2 text-center">
                  <Package className="w-9 h-9 text-surface-700 mb-1" />
                  <p className="text-sm font-medium text-surface-300">Sin resultados</p>
                  <p className="text-xs text-surface-500">
                    {includeOutOfStock
                      ? "Probá con otro término o activá más proveedores"
                      : "Probá con otro término, más proveedores, o «Incluir sin stock»"}
                  </p>
                  <p className="text-xs text-surface-500">
                    Solo aparecen productos con tu precio: los proveedores con tu cuenta o tu lista cargada.{" "}
                    <Link href="/proveedores" className="text-brand-300 hover:text-brand-200 underline underline-offset-2">
                      Configurar proveedores
                    </Link>
                  </p>
                </div>
              )}

              {hydrated && !loading && searched && !nothingAsked && !error && results.length > 0 && filtered.length === 0 && (
                <div className="flex flex-col items-center justify-center py-32 gap-2 text-center">
                  <Package className="w-9 h-9 text-surface-700 mb-1" />
                  <p className="text-sm font-medium text-surface-300">Nada con esos filtros</p>
                  <p className="text-xs text-surface-500">
                    {includeOutOfStock ? "Probá limpiar los filtros de esta búsqueda" : "Activá «Incluir sin stock» o limpiá los filtros"}
                  </p>
                </div>
              )}

              {hydrated && !loading && (!searched || nothingAsked) && (
                <SearchLanding
                  onCategoryClick={handleCategoryClick}
                  onShowAllDrops={() => void showAllPriceDrops()}
                />
              )}

              {hydrated && !loading && !nothingAsked && filtered.length > 0 && <SponsoredStrip />}

              {/* Grid */}
              {hydrated && !loading && !nothingAsked && filtered.length > 0 && viewMode === "grid" && (
                <div
                  className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-3 md:gap-4"
                  data-tour="search-results"
                >
                  {filtered.map((product, i) => (
                    <ProductCard key={`${product.provider}-${product.externalId}-${i}`} product={product} priceMode={priceMode} includeShipping={includeShipping} />
                  ))}
                </div>
              )}

              {/* List */}
              {hydrated && !loading && !nothingAsked && filtered.length > 0 && viewMode === "list" && (
                <div className="pl-board" data-tour="search-results">
                  {filtered.map((product, i) => (
                    <ProductCard
                      key={`${product.provider}-${product.externalId}-${i}`}
                      product={product}
                      priceMode={priceMode}
                      includeShipping={includeShipping}
                      layout="row"
                    />
                  ))}
                </div>
              )}

              {/* Grouped */}
              {hydrated && !loading && !nothingAsked && filtered.length > 0 && viewMode === "grouped" && (
                <div className="flex flex-col gap-5">
                  {Object.entries(groupedByProvider).sort((a, b) => b[1].length - a[1].length).map(([prov, items]) => {
                    const collapsed = collapsedProviders.has(prov);
                    return (
                      <section key={prov}>
                        <button
                          type="button"
                          onClick={() => toggleProviderCollapse(prov)}
                          className="w-full flex items-center gap-2 mb-3 group"
                        >
                          {collapsed ? <ChevronRight className="w-4 h-4 text-surface-500" /> : <ChevronDown className="w-4 h-4 text-surface-500" />}
                          <ProviderBadge provider={prov} variant="inline" size="md" />
                          <span className="text-xs text-surface-500">{items.length}</span>
                          <div className="flex-1 border-b border-surface-800 ml-2" />
                        </button>
                        {!collapsed && (
                          <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-3 md:gap-4">
                            {items.map((p, i) => (
                              <ProductCard key={`${p.provider}-${p.externalId}-${i}`} product={p} priceMode={priceMode} includeShipping={includeShipping} />
                            ))}
                          </div>
                        )}
                      </section>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
    </>
  );
}

