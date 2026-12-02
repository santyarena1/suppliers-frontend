import { NextRequest, NextResponse } from "next/server";
import { fetchTokenOk } from "@/lib/server/fetch-token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
// Deertech arma su catálogo en Cloudflare y solo lo entrega bien cerca de Argentina:
// desde Railway (EE. UU.) contesta 502. Esta función corre en San Pablo.
export const preferredRegion = ["gru1"];

/**
 * Salida de red para los catálogos abiertos de distribuidores (feed-supplier).
 * No es un proxy abierto: solo las URLs de la lista, y con el token del backend.
 */
const ALLOWED_URLS = new Set(["https://deertech-precios.deertech.workers.dev/api/catalogo"]);

export async function GET(req: NextRequest) {
  if (!fetchTokenOk(req, "FEED_FETCH_TOKEN", "RETAIL_FETCH_TOKEN")) {
    return new NextResponse("Forbidden", { status: 403 });
  }
  const url = req.nextUrl.searchParams.get("url") ?? "";
  if (!ALLOWED_URLS.has(url)) return new NextResponse("URL no permitida", { status: 400 });
  try {
    const upstream = await fetch(url, { headers: { Accept: "application/json" }, cache: "no-store" });
    const body = await upstream.text();
    return new NextResponse(body, {
      status: upstream.status,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
        "x-feed-region": process.env.VERCEL_REGION ?? "",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return new NextResponse(`Upstream error: ${message}`, { status: 502 });
  }
}
