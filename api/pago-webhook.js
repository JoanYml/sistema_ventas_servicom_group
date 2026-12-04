// ============================================================
//  Avisos de Mercado Pago (notification_url de cada pago).
//  No se confía en el contenido del aviso: solo se toma el número de
//  pago y se consulta a Mercado Pago con el Access Token. Si el pago
//  está aprobado y el monto coincide, se crea el pedido.
// ============================================================
const { APIError, UUID, respond, readBody, readConfig, supabase, mercadopago, paymentSummary } = require("./_pagos.js");

function paymentIdFrom(req, body) {
  const url = new URL(req.url || "/", "http://x");
  const q = url.searchParams;
  const type = body?.type || body?.topic || q.get("type") || q.get("topic") || "";
  if (type && type !== "payment") return null; // otros avisos (merchant_order, etc.) no se usan
  const id = body?.data?.id ?? q.get("data.id") ?? q.get("id") ?? (/\/(\d+)$/.exec(String(body?.resource || ""))?.[1]);
  return /^\d{1,20}$/.test(String(id || "")) ? String(id) : null;
}

function createHandler({ fetcher = globalThis.fetch, env = process.env } = {}) {
  return async function handler(req, res) {
    try {
      if (!["POST", "GET"].includes(req.method)) { res.setHeader("Allow", "POST, GET"); return respond(res, 405, { ok: false }); }
      const body = req.method === "POST" ? await readBody(req, 8192).catch(() => ({})) : {};
      const id = paymentIdFrom(req, body);
      if (!id) return respond(res, 200, { ok: true, ignored: true });
      const cfg = readConfig(env);
      const rpc = supabase(cfg, fetcher), mp = mercadopago(cfg, fetcher);

      let payment;
      try { payment = await mp(`/v1/payments/${id}`); }
      catch (e) { if (e.status === 404) return respond(res, 200, { ok: true, ignored: true }); throw e; }
      const ref = String(payment?.external_reference || "");
      if (!UUID.test(ref)) return respond(res, 200, { ok: true, ignored: true });

      const session = await rpc("checkout_get", { p_id: ref, p_token: null });
      if (!session) return respond(res, 200, { ok: true, ignored: true });
      const summary = paymentSummary(payment);
      if (summary.status === "approved") {
        try {
          const done = await rpc("checkout_finish", { p_id: ref, p_payment: summary });
          return respond(res, 200, { ok: true, order: done?.order?.id || null });
        } catch (e) {
          // Monto distinto u otra validación: no tiene sentido que Mercado Pago reintente
          if (e.code === "REJECTED") { console.error("pagos: pago aprobado rechazado por validación", ref, id, e.message); return respond(res, 200, { ok: false }); }
          throw e;
        }
      }
      if (session.status === "pendiente") await rpc("checkout_note_payment", { p_id: ref, p_payment: summary });
      respond(res, 200, { ok: true });
    } catch (err) {
      // 500 → Mercado Pago vuelve a enviar el aviso más tarde
      console.error("pagos webhook:", err instanceof APIError ? err.message : err);
      respond(res, 500, { ok: false });
    }
  };
}

module.exports = createHandler();
module.exports.createHandler = createHandler;
