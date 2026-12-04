// ============================================================
//  POST /api/pago   (siempre JSON)
//   {accion:"crear", customer, items}       → reserva y devuelve el enlace de Mercado Pago
//   {accion:"estado", sesion, token, payment_id?} → estado del pago (y el pedido si se aprobó)
//   {accion:"cancelar", sesion, token}      → cancela un pago pendiente y libera el stock
// ============================================================
const {
  APIError, UUID, PAY_MINUTES, GRACE_MS, respond, readBody, readConfig, supabase, mercadopago,
  clientKey, siteOrigin, syncSession
} = require("./_pagos.js");

function cleanItems(items) {
  if (!Array.isArray(items) || !items.length || items.length > 50) throw new APIError(400, "INVALID_BODY", "Tu carrito está vacío o es demasiado grande.");
  return items.map(i => {
    const id = Number(i?.id), qty = Number(i?.qty);
    if (!Number.isSafeInteger(id) || id < 1 || !Number.isInteger(qty) || qty < 1 || qty > 1000) throw new APIError(400, "INVALID_BODY", "Revisa las cantidades del carrito.");
    return { id, qty };
  });
}

function cleanSession(body) {
  if (!UUID.test(String(body.sesion || "")) || !UUID.test(String(body.token || ""))) throw new APIError(400, "INVALID_BODY", "Pago no encontrado.");
  return { p_id: body.sesion, p_token: body.token };
}

// Lo que ve el navegador: sin datos internos de la sesión
function publicView(s) {
  return {
    sesion: s.id, estado: s.status, total: Number(s.total), expira: s.expires_at, url: s.status === "pendiente" ? s.checkout_url : "",
    pago: s.payment?.status ? { estado: s.payment.status, detalle: s.payment.status_detail || "" } : null,
    pedido: s.order || null
  };
}

async function crear(body, ctx) {
  const { req, rpc, mp, cfg } = ctx;
  if (!body.customer || typeof body.customer !== "object" || Array.isArray(body.customer)) throw new APIError(400, "INVALID_BODY", "Completa tus datos.");
  const items = cleanItems(body.items);
  const origin = siteOrigin(req, cfg);
  const s = await rpc("checkout_start", { p_customer: body.customer, p_items: items, p_client: clientKey(req), p_minutes: PAY_MINUTES });

  const c = s.customer, shipping = Number(c.delivery?.cost || 0);
  const prefItems = s.items.map(i => ({
    id: String(i.id), title: String(i.name).slice(0, 250), quantity: Number(i.qty), unit_price: Number(i.price), currency_id: "PEN"
  }));
  if (shipping > 0) prefItems.push({ id: "envio", title: `Envío a ${c.delivery.option}`.slice(0, 250), quantity: 1, unit_price: shipping, currency_id: "PEN" });
  const sum = prefItems.reduce((t, i) => t + i.unit_price * i.quantity, 0);

  try {
    if (Math.abs(sum - Number(s.total)) > 0.01) throw new APIError(500, "TOTAL_MISMATCH", "No pudimos preparar el pago. Inténtalo de nuevo.");
    const back = `${origin}/tienda/?pago=${s.id}`;
    const local = origin.startsWith("http://");
    const pref = await mp("/checkout/preferences", {
      method: "POST", idempotency: s.id,
      body: {
        items: prefItems,
        payer: { name: c.name, email: c.email, identification: { type: "DNI", number: c.dni } },
        external_reference: s.id,
        back_urls: { success: back, failure: back, pending: back },
        ...(local ? {} : { auto_return: "approved", notification_url: `${origin}/api/pago-webhook` }),
        statement_descriptor: "SERVICOM",
        expires: true,
        expiration_date_from: new Date().toISOString(),
        expiration_date_to: new Date(s.expires_at).toISOString(),
        // Sin efectivo, agentes ni banca por internet: pueden tardar días y el stock se libera a los 30 minutos
        payment_methods: { excluded_payment_types: [{ id: "ticket" }, { id: "atm" }, { id: "bank_transfer" }] },
        metadata: { sesion: s.id }
      }
    });
    const url = cfg.mp.startsWith("TEST-") ? (pref.sandbox_init_point || pref.init_point) : pref.init_point;
    if (!/^https:\/\//.test(url || "")) throw new APIError(502, "MP_ERROR", "Mercado Pago no devolvió el enlace de pago.");
    await rpc("checkout_attach", { p_id: s.id, p_preference_id: String(pref.id || ""), p_url: url });
    return { sesion: s.id, token: s.token, url, total: Number(s.total), expira: s.expires_at };
  } catch (err) {
    // Si no se pudo abrir el pago, el stock vuelve de inmediato
    await rpc("checkout_release", { p_id: s.id, p_status: "cancelado" }).catch(e => console.error("pagos: no se pudo liberar", s.id, e.message));
    throw err;
  }
}

async function estado(body, ctx) {
  const { rpc, mp } = ctx;
  let s = await rpc("checkout_get", cleanSession(body));
  if (!s) throw new APIError(404, "NOT_FOUND", "Pago no encontrado.");
  if (s.status !== "aprobado") {
    s = await syncSession(s, { rpc, mp, paymentId: body.payment_id });
    // Pago abandonado: se libera la reserva
    if (s.status === "pendiente" && Date.now() > new Date(s.expires_at).getTime() + GRACE_MS) {
      await rpc("checkout_release", { p_id: s.id, p_status: "expirado" });
      s = { ...s, status: "expirado" };
    }
  }
  return publicView(s);
}

async function cancelar(body, ctx) {
  const { rpc, mp } = ctx;
  let s = await rpc("checkout_get", cleanSession(body));
  if (!s) throw new APIError(404, "NOT_FOUND", "Pago no encontrado.");
  if (s.status === "pendiente") {
    // Por si pagó justo antes de cancelar
    s = await syncSession(s, { rpc, mp });
    if (s.status === "pendiente") {
      await rpc("checkout_release", { p_id: s.id, p_status: "cancelado" });
      s = { ...s, status: "cancelado" };
    }
  }
  return publicView(s);
}

function createHandler({ fetcher = globalThis.fetch, env = process.env } = {}) {
  return async function handler(req, res) {
    try {
      if (req.method !== "POST") { res.setHeader("Allow", "POST"); throw new APIError(405, "METHOD_NOT_ALLOWED", "Método no permitido."); }
      if (!String(req.headers["content-type"] || "").toLowerCase().startsWith("application/json")) throw new APIError(415, "INVALID_BODY", "Usa un formulario JSON.");
      const body = await readBody(req);
      const cfg = readConfig(env);
      const ctx = { req, cfg, rpc: supabase(cfg, fetcher), mp: mercadopago(cfg, fetcher) };
      const actions = { crear, estado, cancelar };
      const action = actions[body?.accion];
      if (!action || !Object.hasOwn(actions, body.accion)) throw new APIError(400, "INVALID_BODY", "Operación inválida.");
      respond(res, 200, await action(body, ctx));
    } catch (err) {
      if (err instanceof APIError) return respond(res, err.status, { error: { code: err.code, message: err.message } });
      console.error("pagos:", err);
      respond(res, 500, { error: { code: "INTERNAL", message: "No pudimos completar el pago. Inténtalo de nuevo." } });
    }
  };
}

module.exports = createHandler();
module.exports.createHandler = createHandler;
