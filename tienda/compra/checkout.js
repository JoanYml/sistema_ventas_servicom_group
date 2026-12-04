// ============================================================
//  Compra: datos, entrega (envío o recojo), comprobante y pago
//  El servidor (api/pago.js + supabase/09_pagos.sql) vuelve a validar
//  todo, recalcula precios y envío y cobra con Mercado Pago; aquí
//  solo se muestra el cálculo al cliente.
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
  const pending=pendingPayment();
  if(pending)return resumePayment(pending);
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

// ---------- Pago con Mercado Pago (api/pago.js) ----------
// El navegador solo guarda la sesión y su llave; el servidor pregunta
// a Mercado Pago si el pago se aprobó y recién ahí crea el pedido.
const PAYMENT_KEY="servicom_pago_pendiente";
const PAY_METHODS={yape:"Yape",visa:"Visa",debvisa:"Visa Débito",master:"Mastercard",debmaster:"Mastercard Débito",amex:"American Express",diners:"Diners Club",account_money:"Saldo de Mercado Pago",credit_card:"Tarjeta de crédito",debit_card:"Tarjeta de débito",prepaid_card:"Tarjeta prepago"};
const PAY_REJECTIONS={
  cc_rejected_insufficient_amount:"La tarjeta no tiene fondos suficientes.",
  cc_rejected_bad_filled_security_code:"El código de seguridad no es correcto.",
  cc_rejected_bad_filled_date:"La fecha de vencimiento no es correcta.",
  cc_rejected_bad_filled_card_number:"El número de tarjeta no es correcto.",
  cc_rejected_bad_filled_other:"Algún dato de la tarjeta no es correcto.",
  cc_rejected_call_for_authorize:"Tu banco necesita que autorices el pago. Llámalo y vuelve a intentarlo.",
  cc_rejected_card_disabled:"La tarjeta no está activada. Actívala con tu banco o usa otra.",
  cc_rejected_max_attempts:"Superaste los intentos permitidos. Usa otro medio de pago.",
  cc_rejected_duplicated_payment:"Ya hiciste un pago por este monto. Si necesitas pagar de nuevo, usa otro medio.",
  cc_rejected_high_risk:"El pago fue rechazado por seguridad. Prueba con otro medio de pago."
};
function paymentMethodLabel(p){return p?(PAY_METHODS[p.method]||PAY_METHODS[p.type]||"Mercado Pago"):""}
function pendingPayment(){try{const v=JSON.parse(localStorage.getItem(PAYMENT_KEY)||"null");return v&&v.sesion&&v.token?v:null}catch{return null}}
function setPendingPayment(v){try{v?localStorage.setItem(PAYMENT_KEY,JSON.stringify(v)):localStorage.removeItem(PAYMENT_KEY)}catch(e){console.warn(e)}}
async function paymentAPI(body){
  let res;
  try{res=await fetch("/api/pago",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})}
  catch{throw Object.assign(new Error("Revisa tu conexión a internet y vuelve a intentarlo."),{status:0})}
  const data=await res.json().catch(()=>({}));
  if(!res.ok)throw Object.assign(new Error(data.error?.message||"No pudimos conectar con el pago. Inténtalo de nuevo."),{status:res.status});
  return data;
}
const payStep=n=>`<div class="checkout-steps"><span class="step done">1. Datos ✓</span><span class="step ${n>2?"done":"active"}">2. Pago${n>2?" ✓":""}</span><span class="step ${n>2?"active":""}">3. Listo</span></div>`;

function showPayment(c,q){
  $("#checkoutContent").innerHTML=`
  ${payStep(2)}
  <h2>Pagar con Mercado Pago</h2>
  <div class="pay-box">
    <p>Pagas en la página segura de Mercado Pago. Puedes usar:</p>
    <ul class="pay-methods"><li>Tarjeta de crédito</li><li>Tarjeta de débito</li><li>Saldo de Mercado Pago</li></ul>
  </div>
  <div class="checkout-totals">
    <div><span>Subtotal</span><span>${money(q.subtotal)}</span></div>
    <div><span>${q.method==="recojo"?"Recojo en sucursal":`Envío a ${escapeHTML(q.option.name)}`}</span><span>${q.shipping===0?"Gratis":money(q.shipping)}</span></div>
    <div class="grand"><span>Total a pagar</span><strong>${money(q.total)}</strong></div>
  </div>
  <p class="order-detail">Reservamos tus productos por 30 minutos mientras pagas. Al terminar, Mercado Pago te devuelve a la tienda con tu número de pedido.</p>
  <div class="checkout-actions"><button class="secondary-btn" id="backToData" type="button">Volver</button><button class="primary-btn" id="payBtn" type="button">Ir a pagar ${money(q.total)}</button></div>`;
  $("#payBtn").onclick=()=>startPayment(c);
  $("#backToData").onclick=checkout;
}

async function startPayment(c){
  const btn=$("#payBtn"),label=btn.textContent;
  btn.disabled=true;btn.textContent="Abriendo Mercado Pago…";
  try{
    const r=await paymentAPI({accion:"crear",customer:c,items:cart.map(i=>({id:i.id,qty:i.qty}))});
    setPendingPayment({sesion:r.sesion,token:r.token,total:r.total,at:Date.now()});
    location.assign(r.url);
  }catch(err){
    console.error(err);
    toast(err.message);
    try{await refreshDB()}catch(e){console.warn(e)}
    syncCartWithCatalog();renderCart();updateCount();renderProducts();
    btn.disabled=false;btn.textContent=label;
  }
}

function paymentScreen(title,text,buttons=[],{busy=false,tone=""}={}){
  $("#checkoutContent").innerHTML=`
  ${payStep(2)}
  <div class="pay-status ${tone}" role="status">
    ${busy?'<span class="pay-spinner" aria-hidden="true"></span>':""}
    <h2>${title}</h2><p>${text}</p>
  </div>
  ${buttons.length?`<div class="checkout-actions pay-status-actions">${buttons.map((b,i)=>`<button type="button" class="${b.primary?"primary-btn":"secondary-btn"}" data-pay-btn="${i}">${b.label}</button>`).join("")}</div>`:""}`;
  buttons.forEach((b,i)=>{$(`[data-pay-btn="${i}"]`).onclick=b.onClick});
  $("#checkoutModal").classList.remove("hidden");
}

async function paymentApproved(order){
  setPendingPayment(null);
  rememberOrder(order);
  cart=[];saveCart();
  try{await refreshDB()}catch(e){console.warn(e)}
  renderCart();updateCount();
  showVoucher(order);
}

function showPaymentResult(r,p){
  const close={label:"Seguir comprando",onClick:closeAll};
  const cancel={label:"Cancelar compra",onClick:()=>cancelPayment(p)};
  const goPay={label:"Ir a pagar",primary:true,onClick:()=>location.assign(r.url)};
  if(r.estado==="aprobado"&&r.pedido)return paymentApproved(r.pedido);
  if(r.estado==="cancelado"||r.estado==="expirado"){
    setPendingPayment(null);
    refreshDB().then(()=>{syncCartWithCatalog();renderCart();updateCount();renderProducts()}).catch(e=>console.warn(e));
    return paymentScreen(r.estado==="expirado"?"El tiempo para pagar terminó":"Compra cancelada",
      "No se hizo ningún cobro. Tus productos siguen en el carrito por si quieres comprarlos.",[{label:"Volver a la tienda",primary:true,onClick:closeAll}]);
  }
  const limit=r.expira?new Date(r.expira).toLocaleTimeString("es-PE",{hour:"2-digit",minute:"2-digit",hour12:false}):"";
  const pay=r.pago?.estado;
  if(pay==="rejected"||pay==="cancelled")
    return paymentScreen("Tu pago no fue aprobado",`${escapeHTML(PAY_REJECTIONS[r.pago.detalle]||"Mercado Pago rechazó el pago.")} Puedes intentarlo de nuevo con el mismo u otro medio de pago${limit?` hasta las ${limit}`:""}.`,
      [...(r.url?[{...goPay,label:"Intentar de nuevo"}]:[]),cancel],{tone:"is-error"});
  if(pay==="in_process"||pay==="pending"||pay==="authorized")
    return paymentScreen("Tu pago está en revisión","Mercado Pago está revisando el pago. Apenas se apruebe verás aquí tu número de pedido; no vuelvas a pagar.",
      [{label:"Actualizar",primary:true,onClick:()=>resumePayment(p,{tries:3})},close]);
  return paymentScreen("Tu pago está pendiente",`Todavía no recibimos tu pago${limit?`. Tienes hasta las ${limit} para completarlo`:""}. Tus productos siguen reservados.`,
    [...(r.url?[goPay]:[]),cancel,close]);
}

async function resumePayment(p,{tries=1,paymentId=""}={}){
  paymentScreen("Verificando tu pago…","Estamos confirmando el pago con Mercado Pago. No cierres esta página.",[],{busy:true});
  for(let i=0;i<tries;i++){
    try{
      const r=await paymentAPI({accion:"estado",sesion:p.sesion,token:p.token,...(paymentId?{payment_id:paymentId}:{})});
      const waiting=r.estado==="pendiente"&&(!r.pago||["in_process","pending","authorized"].includes(r.pago.estado));
      if(!waiting||i===tries-1)return showPaymentResult(r,p);
    }catch(err){
      if(err.status===404){setPendingPayment(null);return paymentScreen("No encontramos este pago","Si pagaste, busca tu pedido en «Mis pedidos» con tu número de pedido y DNI.",[{label:"Volver a la tienda",primary:true,onClick:closeAll}])}
      if(i===tries-1)return paymentScreen("No pudimos verificar el pago",escapeHTML(err.message),[{label:"Reintentar",primary:true,onClick:()=>resumePayment(p,{tries:3,paymentId})},{label:"Cerrar",onClick:closeAll}],{tone:"is-error"});
    }
    await new Promise(ok=>setTimeout(ok,2500));
  }
}

async function cancelPayment(p){
  paymentScreen("Cancelando…","Estamos liberando tus productos.",[],{busy:true});
  try{showPaymentResult(await paymentAPI({accion:"cancelar",sesion:p.sesion,token:p.token}),p)}
  catch(err){paymentScreen("No pudimos cancelar",escapeHTML(err.message),[{label:"Reintentar",primary:true,onClick:()=>cancelPayment(p)},{label:"Cerrar",onClick:closeAll}],{tone:"is-error"})}
}

// Al volver de Mercado Pago (o al abrir la tienda con un pago sin terminar)
async function checkPaymentOnLoad(){
  const params=new URLSearchParams(location.search),sesion=params.get("pago");
  const p=pendingPayment();
  if(sesion){
    const paymentId=params.get("payment_id")||params.get("collection_id")||"";
    // Solo se espera el aviso si Mercado Pago indica que hubo un pago
    const status=params.get("status")||params.get("collection_status")||"";
    const tries=["approved","pending","in_process","authorized"].includes(status)?8:1;
    history.replaceState(null,"",location.pathname+location.hash);
    if(!p||p.sesion!==sesion)return paymentScreen("Estamos procesando tu pago","Abriste el regreso de Mercado Pago en otro navegador. Si el pago se aprobó, recibirás tu número de pedido; con él y tu DNI puedes verlo en «Mis pedidos».",[{label:"Entendido",primary:true,onClick:closeAll}]);
    return resumePayment(p,{tries,paymentId});
  }
  if(!p)return;
  try{
    const r=await paymentAPI({accion:"estado",sesion:p.sesion,token:p.token});
    if(r.estado==="aprobado"&&r.pedido){
      setPendingPayment(null);rememberOrder(r.pedido);cart=[];saveCart();
      try{await refreshDB()}catch(e){console.warn(e)}
      renderCart();updateCount();toast(`Tu pago fue aprobado. Pedido ${r.pedido.id}`);
    }else if(r.estado!=="pendiente")setPendingPayment(null);
  }catch(err){if(err.status===404)setPendingPayment(null)}
}
setTimeout(checkPaymentOnLoad,0);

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
  const c=o.customer,shipping=Number(c.delivery?.cost||0),subtotal=Number(c.subtotal??(o.total-shipping)),pay=c.payment;
  $("#checkoutContent").innerHTML=`
  ${payStep(3)}
  <p class="eyebrow">Pago aprobado</p><h2>¡Gracias por tu compra!</h2>
  <div class="voucher">
    <h3>CONSTANCIA DE PEDIDO</h3><div class="line"></div>
    <p>Empresa: ${escapeHTML(empresaPendiente(EMPRESA.razonSocial)?EMPRESA.nombreComercial:EMPRESA.razonSocial)}${empresaPendiente(EMPRESA.ruc)?"":` · RUC ${escapeHTML(EMPRESA.ruc)}`}</p>
    <p>Pedido: ${escapeHTML(o.id)}</p><p>Fecha: ${new Date(o.date).toLocaleString("es-PE")}</p>
    <div class="line"></div>
    ${o.items.map(i=>`<p>${escapeHTML(i.name)} x${i.qty} — ${money(i.price*i.qty)}</p>`).join("")}
    <div class="line"></div>
    <p>Subtotal: ${money(subtotal)}</p>
    <p>${c.delivery?.method==="recojo"?"Recojo en sucursal":"Envío"}: ${shipping===0?"Gratis":money(shipping)}</p>
    <p><b>TOTAL PAGADO: ${money(o.total)}</b></p>
    ${pay?`<p>Pago: Mercado Pago · ${escapeHTML(paymentMethodLabel(pay))}${pay.id?` · Operación ${escapeHTML(pay.id)}`:""}</p>`:""}
    <div class="line"></div>
    <p>Cliente: ${escapeHTML(c.name)}</p><p>DNI: ${escapeHTML(c.dni)}</p>
    <p>Entrega: ${orderDeliveryText(c)}</p>
    <p>Comprobante solicitado: ${orderReceiptText(c)}</p>
    <div class="line"></div>
    <p style="text-align:center">Esta constancia no reemplaza a la boleta o factura.</p>
  </div>
  <p class="order-detail">Guarda tu número de pedido <b>${escapeHTML(o.id)}</b>: con él y tu DNI puedes ver el estado desde cualquier celular.</p>
  <button id="afterVoucher" class="primary-btn full">Ver mis pedidos</button>`;
  $("#checkoutModal").classList.remove("hidden");
  $("#afterVoucher").onclick=()=>{closeAll();openOrders()};
  renderProducts();
}
