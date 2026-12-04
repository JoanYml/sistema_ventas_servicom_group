// ============================================================
//  Pagos con Mercado Pago: código compartido por api/pago.js y
//  api/pago-webhook.js. Vercel no publica como función los archivos
//  de api/ que empiezan con "_".
//
//  Variables del servidor (Vercel → Settings → Environment Variables):
//   MP_ACCESS_TOKEN            Access Token de Mercado Pago (Sensitive)
//                              También se acepta MC_ACCESS_TOKEN.
//   SUPABASE_URL               URL del proyecto de Supabase
//   SUPABASE_SERVICE_ROLE_KEY  Clave service_role (Sensitive)
//   SITE_URL                   Opcional: dirección pública de la tienda
//
//  Ninguna clave sale del servidor. El navegador nunca decide si un
//  pago está aprobado: siempre se pregunta a Mercado Pago.
// ============================================================
const crypto = require("node:crypto");

const MP_API = "https://api.mercadopago.com";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAY_MINUTES = 30;          // tiempo para pagar; luego el stock se libera
const GRACE_MS = 15 * 60 * 1000; // margen para pagos hechos al último minuto

class APIError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

function respond(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  res.end(JSON.stringify(body));
}

async function readBody(req, limit = 16384) {
  if (req.body !== undefined) {
    const value = typeof req.body === "string" ? req.body : JSON.stringify(req.body ?? {});
    if (Buffer.byteLength(value) > limit) throw new APIError(413, "BODY_TOO_LARGE", "El formulario es demasiado largo.");
    try { return JSON.parse(value || "{}"); } catch { throw new APIError(400, "INVALID_BODY", "Formulario inválido."); }
  }
  let text = "";
  for await (const chunk of req) {
    text += chunk;
    if (Buffer.byteLength(text) > limit) throw new APIError(413, "BODY_TOO_LARGE", "El formulario es demasiado largo.");
  }
  try { return JSON.parse(text || "{}"); } catch { throw new APIError(400, "INVALID_BODY", "Formulario inválido."); }
}

function readConfig(env) {
  const url = (env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const service = (env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const mp = (env.MP_ACCESS_TOKEN || env.MC_ACCESS_TOKEN || "").trim();
  const missing = [!url && "SUPABASE_URL", !service && "SUPABASE_SERVICE_ROLE_KEY", !mp && "MP_ACCESS_TOKEN"].filter(Boolean);
  if (missing.length) throw new APIError(503, "SETUP_REQUIRED", "Los pagos todavía no están configurados. Inténtalo más tarde o escríbenos por el chat.");
  return { url, service, mp, site: (env.SITE_URL || "").trim().replace(/\/+$/, "") };
}

// Cliente de Supabase (solo funciones RPC, con la clave del servidor)
function supabase(cfg, fetcher) {
  return async function rpc(name, args) {
    let res;
    try {
      res = await fetcher(`${cfg.url}/rest/v1/rpc/${name}`, {
        method: "POST",
        headers: { apikey: cfg.service, Authorization: `Bearer ${cfg.service}`, "Content-Type": "application/json" },
        body: JSON.stringify(args), signal: AbortSignal.timeout(15000)
      });
    } catch { throw new APIError(502, "DB_UNAVAILABLE", "No pudimos conectar con la tienda. Inténtalo de nuevo."); }
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    if (!res.ok) {
      // Los mensajes de validación (raise exception) son para el cliente
      if (data?.code === "P0001") throw new APIError(400, "REJECTED", data.message);
      if (["PGRST202", "42883"].includes(data?.code)) throw new APIError(503, "SETUP_REQUIRED", "Los pagos todavía no están activados en la base de datos.");
      console.error("pagos: rpc", name, res.status, data?.code, data?.message);
      throw new APIError(502, "DB_ERROR", "No pudimos completar la operación. Inténtalo de nuevo.");
    }
    return data;
  };
}

// Cliente de la API de Mercado Pago
function mercadopago(cfg, fetcher) {
  return async function mp(path, { method = "GET", body, idempotency } = {}) {
    let res;
    try {
      res = await fetcher(MP_API + path, {
        method,
        headers: {
          Authorization: `Bearer ${cfg.mp}`, "Content-Type": "application/json",
          ...(idempotency ? { "X-Idempotency-Key": idempotency } : {})
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(15000)
      });
    } catch { throw new APIError(502, "MP_UNAVAILABLE", "No pudimos conectar con Mercado Pago. Inténtalo de nuevo."); }
    let data = null;
    try { data = await res.json(); } catch { data = null; }
    if (!res.ok) {
      console.error("pagos: mercadopago", method, path.split("?")[0], res.status, data?.message || data?.error);
      throw new APIError(res.status === 404 ? 404 : 502, "MP_ERROR", "Mercado Pago no respondió como esperábamos. Inténtalo de nuevo.");
    }
    return data;
  };
}

function clientKey(req) {
  const ip = String(req.headers["x-forwarded-for"] || req.headers["x-real-ip"] || req.socket?.remoteAddress || "").split(",")[0].trim();
  return crypto.createHash("sha256").update("servicom-pago:" + ip).digest("hex").slice(0, 32);
}

// Dirección pública de la tienda para volver desde Mercado Pago
function siteOrigin(req, cfg) {
  if (/^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(cfg.site)) return cfg.site;
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim().toLowerCase();
  if (!/^[a-z0-9.-]+(:\d{2,5})?$/.test(host)) throw new APIError(400, "INVALID_HOST", "Solicitud inválida.");
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  return `${local ? "http" : "https"}://${host}`;
}

// Resumen del pago que se guarda y se valida en la base de datos
function paymentSummary(p) {
  return {
    id: String(p.id ?? ""), status: String(p.status || ""), status_detail: String(p.status_detail || ""),
    amount: Number(p.transaction_amount), currency: String(p.currency_id || ""),
    method: String(p.payment_method_id || ""), type: String(p.payment_type_id || ""),
    approved_at: p.date_approved || null
  };
}

// Pregunta a Mercado Pago por los pagos de una sesión y, si hay uno
// aprobado, crea el pedido. Devuelve la sesión actualizada.
async function syncSession(session, { rpc, mp, paymentId } = {}) {
  if (!session || session.status === "aprobado") return session;
  let payments = [];
  if (paymentId && /^\d{1,20}$/.test(String(paymentId))) {
    try {
      const p = await mp(`/v1/payments/${paymentId}`);
      if (p && p.external_reference === session.id) payments.push(p);
    } catch (e) { if (e.status !== 404) throw e; }
  }
  if (!payments.length) {
    const found = await mp(`/v1/payments/search?external_reference=${encodeURIComponent(session.id)}&sort=date_created&criteria=desc&limit=10`);
    payments = (found?.results || []).filter(p => p.external_reference === session.id);
  }
  if (!payments.length) return session;
  const approved = payments.find(p => p.status === "approved");
  if (approved) return rpc("checkout_finish", { p_id: session.id, p_payment: paymentSummary(approved) });
  const latest = paymentSummary(payments[0]);
  if (session.status === "pendiente" && (session.payment?.id !== latest.id || session.payment?.status !== latest.status)) {
    await rpc("checkout_note_payment", { p_id: session.id, p_payment: latest });
  }
  return { ...session, payment: latest };
}

module.exports = { APIError, UUID, PAY_MINUTES, GRACE_MS, respond, readBody, readConfig, supabase, mercadopago, clientKey, siteOrigin, paymentSummary, syncSession };
