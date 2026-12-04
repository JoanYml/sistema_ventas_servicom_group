// ============================================================
//  Compra: datos, entrega (envío o recojo), comprobante y pago
//  El servidor (create_order) vuelve a validar todo y recalcula
//  precios y envío; aquí solo se muestra el cálculo al cliente.
// ============================================================

const LEGAL_URL="legal.html";

function libroLink(texto="Libro de Reclamaciones"){
  const url=empresaPendiente(EMPRESA.libroReclamaciones)?`${LEGAL_URL}#reclamaciones`:EMPRESA.libroReclamaciones;
  return `<a href="${escapeHTML(url)}" target="_blank" rel="noopener">${texto}</a>`;
}

function checkoutQuote(form){
  const subtotal=totalCart();
  const method=form.querySelector('[name="method"]:checked')?.value||"envio";
  const optionId=Number(method==="envio"?form.district?.value:form.querySelector('[name="branch"]:checked')?.value);
  const option=deliveryOptions(method).find(o=>o.id===optionId)||null;
  const shipping=shippingCost(option,subtotal);
  return{subtotal,method,option,shipping,total:subtotal+shipping};
}

function deliveryOptionLabel(o){
  return `${escapeHTML(o.name)} · ${shippingCost(o,totalCart())===0?"Gratis":money(o.price)}`;
}

function checkout(){
  if(!cart.length)return toast("Tu carrito está vacío");
  const zones=deliveryOptions("envio"),branches=deliveryOptions("recojo");
  const threshold=freeShippingThreshold(),subtotal=totalCart();
  const cheapest=zones.length?Math.min(...zones.map(z=>z.price)):0;
  const noOptions=!zones.length&&!branches.length;
  const firstMethod=zones.length?"envio":"recojo";

  $("#checkoutContent").innerHTML=`
  <div class="checkout-steps"><span class="step active">1. Datos</span><span class="step">2. Pago</span><span class="step">3. Listo</span></div>
  <h2>Completa tu compra</h2>
  <form id="customerForm" class="checkout-form">
    <fieldset class="checkout-block">
      <legend>Tus datos</legend>
      <div class="form-grid">
        <label class="span-2">Nombre completo<input name="name" autocomplete="name" minlength="2" maxlength="120" required></label>
        <label>DNI<input name="dni" inputmode="numeric" pattern="[0-9]{8}" maxlength="8" required title="8 dígitos"></label>
        <label>Celular o teléfono<input name="phone" type="tel" inputmode="numeric" autocomplete="tel" pattern="[0-9]{9}" maxlength="9" required title="9 dígitos"></label>
        <label class="span-2">Correo<input name="email" type="email" autocomplete="email" maxlength="120" required></label>
      </div>
    </fieldset>

    <fieldset class="checkout-block">
      <legend>Entrega</legend>
      ${noOptions?`<p class="checkout-alert">No pudimos cargar las opciones de entrega. Actualiza la página o escríbenos por el chat.</p>`:`
      <div class="choice-row" role="radiogroup" aria-label="Forma de entrega">
        ${zones.length?`<label class="choice-card"><input type="radio" name="method" value="envio" ${firstMethod==="envio"?"checked":""}><span><b>Envío a domicilio</b><small>${subtotal>=threshold?"Gratis para este pedido":`Desde ${money(cheapest)} · gratis desde ${money(threshold)}`}</small></span></label>`:""}
        ${branches.length?`<label class="choice-card"><input type="radio" name="method" value="recojo" ${firstMethod==="recojo"?"checked":""}><span><b>Recojo en sucursal</b><small>Gratis</small></span></label>`:""}
      </div>
      <div class="form-grid delivery-panel" data-panel="envio">
        <label class="span-2">Distrito<select name="district">${zones.map(z=>`<option value="${z.id}">${deliveryOptionLabel(z)}</option>`).join("")}</select></label>
        <label class="span-2">Dirección<textarea name="address" rows="2" autocomplete="street-address" maxlength="300" placeholder="Calle, número, urbanización"></textarea></label>
        <label class="span-2"><span>Referencia <span class="optional">(opcional)</span></span><input name="reference" maxlength="200" placeholder="Ej.: frente al parque, puerta verde"></label>
      </div>
      <div class="branch-list delivery-panel" data-panel="recojo" role="radiogroup" aria-label="Sucursal">
        ${branches.map((b,i)=>`<label class="choice-card"><input type="radio" name="branch" value="${b.id}" ${i===0?"checked":""}><span><b>${escapeHTML(b.name)}</b>${b.detail?`<small>${escapeHTML(b.detail)}</small>`:""}</span></label>`).join("")}
        <p class="order-detail">Te avisaremos por teléfono cuando tu pedido esté listo. Lleva tu DNI para recogerlo.</p>
      </div>`}
    </fieldset>

    <fieldset class="checkout-block">
      <legend>Comprobante</legend>
      <div class="choice-row" role="radiogroup" aria-label="Tipo de comprobante">
        <label class="choice-card"><input type="radio" name="receipt" value="boleta" checked><span><b>Boleta</b><small>A nombre de la persona</small></span></label>
        <label class="choice-card"><input type="radio" name="receipt" value="factura"><span><b>Factura</b><small>Para empresas con RUC</small></span></label>
      </div>
      <div class="form-grid invoice-fields" hidden>
        <label>RUC<input name="ruc" inputmode="numeric" pattern="(10|15|16|17|20)[0-9]{9}" maxlength="11" title="11 dígitos, empieza con 10, 15, 16, 17 o 20"></label>
        <label>Razón social<input name="business_name" maxlength="150" autocomplete="organization"></label>
      </div>
    </fieldset>

    <div class="checkout-totals" aria-live="polite">
      <div><span>Subtotal</span><span data-q="subtotal"></span></div>
      <div><span data-q="shipping-label">Envío</span><span data-q="shipping"></span></div>
      <div class="grand"><span>Total</span><strong data-q="total"></strong></div>
    </div>

    <label class="terms-check">
      <input type="checkbox" name="accepted_terms" required>
      <span>Leí y acepto los <a href="${LEGAL_URL}#terminos" target="_blank" rel="noopener">términos y condiciones</a> y la <a href="${LEGAL_URL}#privacidad" target="_blank" rel="noopener">política de privacidad</a>.</span>
    </label>
    <button class="primary-btn full" ${noOptions?"disabled":""}>Continuar al pago</button>
    <p class="checkout-legal-note">Cambios y garantías: <a href="${LEGAL_URL}#cambios" target="_blank" rel="noopener">ver política</a> · ${libroLink()}</p>
  </form>`;

  const form=$("#customerForm");
  const refresh=()=>{
    const method=form.querySelector('[name="method"]:checked')?.value||firstMethod;
    form.querySelectorAll(".delivery-panel").forEach(p=>{p.hidden=p.dataset.panel!==method});
    if(form.address)form.address.required=method==="envio";
    const isFactura=form.receipt.value==="factura";
    form.querySelector(".invoice-fields").hidden=!isFactura;
    form.ruc.required=isFactura;form.business_name.required=isFactura;
    const q=checkoutQuote(form);
    form.querySelector('[data-q="subtotal"]').textContent=money(q.subtotal);
    form.querySelector('[data-q="shipping-label"]').textContent=q.method==="recojo"?"Recojo en sucursal":`Envío${q.option?` a ${q.option.name}`:""}`;
    form.querySelector('[data-q="shipping"]').textContent=q.shipping===0?"Gratis":money(q.shipping);
    form.querySelector('[data-q="total"]').textContent=money(q.total);
  };
  form.addEventListener("change",refresh);
  refresh();
  $("#checkoutModal").classList.remove("hidden");

  form.onsubmit=e=>{
    e.preventDefault();
    const d=Object.fromEntries(new FormData(form));
    const q=checkoutQuote(form);
    if(!q.option)return toast("Elige un distrito o una sucursal");
    const customer={
      name:d.name.trim(),dni:d.dni.trim(),phone:d.phone.trim(),email:d.email.trim(),
      address:q.method==="envio"?(d.address||"").trim():"",reference:q.method==="envio"?(d.reference||"").trim():"",
      accepted_terms:form.accepted_terms.checked,
      delivery:{method:q.method,option_id:q.option.id},
      receipt:d.receipt==="factura"?{type:"factura",ruc:d.ruc.trim(),business_name:d.business_name.trim()}:{type:"boleta"}
    };
    showPayment(customer,q);
  };
}

function showPayment(c,q){
  $("#checkoutContent").innerHTML=`
  <div class="checkout-steps"><span class="step done">1. Datos ✓</span><span class="step active">2. Pago</span><span class="step">3. Listo</span></div>
  <p class="eyebrow">Pago simulado</p><h2>Pago con tarjeta</h2>
  <div class="payment-card"><div class="form-grid">
    <label>Número de tarjeta<input id="card" maxlength="19" placeholder="4111 1111 1111 1111"></label>
    <label>Nombre en tarjeta<input id="cardName"></label>
    <label>Vencimiento<input id="exp" maxlength="5" placeholder="MM/AA"></label>
    <label>CVV<input id="cvv" maxlength="4"></label>
  </div></div>
  <div class="checkout-totals">
    <div><span>Subtotal</span><span>${money(q.subtotal)}</span></div>
    <div><span>${q.method==="recojo"?"Recojo en sucursal":`Envío a ${escapeHTML(q.option.name)}`}</span><span>${q.shipping===0?"Gratis":money(q.shipping)}</span></div>
    <div class="grand"><span>Monto a cargar</span><strong>${money(q.total)}</strong></div>
  </div>
  <p class="order-detail">Simulación: no se realiza ningún cargo real.</p>
  <div class="checkout-actions"><button class="secondary-btn" id="backToData" type="button">Volver</button><button class="primary-btn" id="payBtn">Pagar ${money(q.total)}</button></div>`;
  $("#payBtn").onclick=()=>finishPayment(c);
  $("#backToData").onclick=checkout;
}

async function finishPayment(c){
  const btn=$("#payBtn"),label=btn.textContent;
  btn.disabled=true;btn.textContent="Procesando...";
  try{
    const o=await apiCreateOrder(c,cart.map(i=>({id:i.id,qty:i.qty})));
    cart=[];saveCart();showVoucher(o);
  }catch(err){
    console.error(err);
    toast(err.message||"No se pudo registrar el pedido");
    try{await refreshDB()}catch(e){console.warn(e)}
    syncCartWithCatalog();renderCart();updateCount();renderProducts();
    btn.disabled=false;btn.textContent=label;
  }
}

// Resumen de entrega y comprobante de un pedido (también lo usa "Mis pedidos")
function orderDeliveryText(c){
  const d=c.delivery;
  if(d?.method==="recojo")return `Recojo en ${escapeHTML(d.option)}${d.detail?` · ${escapeHTML(d.detail)}`:""}`;
  const district=c.district?`${escapeHTML(c.district)} · `:"";
  return `Envío a ${district}${escapeHTML(c.address||"")}${c.reference?` (Ref.: ${escapeHTML(c.reference)})`:""}`;
}
function orderReceiptText(c){
  const r=c.receipt;
  if(r?.type==="factura")return `Factura · RUC ${escapeHTML(r.ruc)} · ${escapeHTML(r.business_name)}`;
  return "Boleta";
}

function showVoucher(o){
  const c=o.customer,shipping=Number(c.delivery?.cost||0),subtotal=Number(c.subtotal??(o.total-shipping));
  $("#checkoutContent").innerHTML=`
  <div class="checkout-steps"><span class="step done">1. Datos ✓</span><span class="step done">2. Pago ✓</span><span class="step active">3. Listo</span></div>
  <p class="eyebrow">Constancia de demostración</p><h2>Compra registrada</h2>
  <div class="voucher">
    <h3>VOUCHER DE VENTA — DEMO</h3><div class="line"></div>
    <p>Empresa: ${escapeHTML(empresaPendiente(EMPRESA.razonSocial)?EMPRESA.nombreComercial:EMPRESA.razonSocial)}${empresaPendiente(EMPRESA.ruc)?"":` · RUC ${escapeHTML(EMPRESA.ruc)}`}</p>
    <p>Pedido: ${escapeHTML(o.id)}</p><p>Fecha: ${new Date(o.date).toLocaleString("es-PE")}</p>
    <div class="line"></div>
    ${o.items.map(i=>`<p>${escapeHTML(i.name)} x${i.qty} — ${money(i.price*i.qty)}</p>`).join("")}
    <div class="line"></div>
    <p>Subtotal: ${money(subtotal)}</p>
    <p>${c.delivery?.method==="recojo"?"Recojo en sucursal":"Envío"}: ${shipping===0?"Gratis":money(shipping)}</p>
    <p><b>TOTAL: ${money(o.total)}</b></p>
    <div class="line"></div>
    <p>Cliente: ${escapeHTML(c.name)}</p><p>DNI: ${escapeHTML(c.dni)}</p>
    <p>Entrega: ${orderDeliveryText(c)}</p>
    <p>Comprobante solicitado: ${orderReceiptText(c)}</p>
    <div class="line"></div>
    <p style="text-align:center">DOCUMENTO SIMULADO — SIN VALIDEZ TRIBUTARIA</p>
  </div>
  <p class="order-detail">Guarda tu número de pedido <b>${escapeHTML(o.id)}</b>: con él y tu DNI puedes ver el estado desde cualquier celular.</p>
  <button id="afterVoucher" class="primary-btn full">Ver mis pedidos</button>`;
  $("#afterVoucher").onclick=()=>{closeAll();openOrders()};
  renderProducts();
}
