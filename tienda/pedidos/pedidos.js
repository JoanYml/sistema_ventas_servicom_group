function reorder(orderId){
  const db=getDB();
  const order=db.orders.find(o=>o.id===orderId);
  if(!order)return;
  let added=0,adjusted=0;
  order.items.forEach(i=>{
    const p=db.products.find(x=>x.id===i.id);
    if(!p||!p.active||p.stock<1)return;
    const existing=cart.find(c=>c.id===i.id);
    const currentQty=existing?existing.qty:0;
    const room=Math.max(0,p.stock-currentQty);
    if(room<=0)return;
    const addQty=Math.min(i.qty,room);
    if(addQty<i.qty)adjusted++;
    if(existing){existing.qty+=addQty;existing.lastPrice=Number(p.price);existing.lastStock=Number(p.stock)}
    else cart.push({id:i.id,qty:addQty,lastPrice:Number(p.price),lastStock:Number(p.stock)});
    added++;
  });
  saveCart();
  if(added)toast(adjusted?"Se agregaron al carrito (algunas cantidades se ajustaron por stock)":"Pedido agregado nuevamente al carrito","Ver carrito",openCart);
  else toast("Los productos de ese pedido ya no están disponibles");
}
const ORDER_STEPS=["Confirmado","Despachando","Enviando","Entregado"];
function orderCard(o){
  const reached=ORDER_STEPS.indexOf(o.status);
  return `<div class="order-card"><div class="order-head"><div><strong>${escapeHTML(o.id)}</strong><div class="order-detail">${new Date(o.date).toLocaleString("es-PE")} · ${escapeHTML(o.customer.name)}</div></div><b>${money(o.total)}</b></div>`
    +`<div class="status-timeline">${ORDER_STEPS.map((s,i)=>`<span class="${i<=reached?"done":""}">${s}</span>`).join("")}</div>`
    +`<div class="order-detail" style="margin-top:10px">${o.items.map(i=>`${escapeHTML(i.name)} × ${i.qty}`).join(" · ")}</div>`
    +(o.customer.delivery?`<div class="order-delivery">${orderDeliveryText(o.customer)}<br>Comprobante: ${orderReceiptText(o.customer)}${Number(o.customer.delivery.cost)>0?` · Envío ${money(o.customer.delivery.cost)}`:""}</div>`:"")
    +`<div class="order-actions"><button class="reorder-btn" type="button" onclick="reorder('${escapeHTML(o.id)}')">🔁 Comprar de nuevo</button></div></div>`;
}
function renderOrdersList(){
  const db=getDB();
  $("#ordersList").innerHTML=db.orders.length?db.orders.map(orderCard).join(""):'<div class="empty"><span class="empty-icon">📦</span>Aún no hay pedidos en este navegador. Búscalo con tu número de pedido y DNI.</div>';
}
async function openOrders(){
  try{await refreshDB()}catch(err){console.warn(err)}
  const box=$("#orderLookup");
  if(box&&!box.dataset.ready){
    box.dataset.ready="1";
    box.innerHTML=`<p>¿Compraste desde otro celular o navegador? Encuentra tu pedido con su número y tu DNI.</p>
      <label>Número de pedido<input name="order" placeholder="SG-20261204-1001" maxlength="40" autocomplete="off" required></label>
      <label>DNI<input name="dni" inputmode="numeric" pattern="[0-9]{8}" maxlength="8" required title="8 dígitos"></label>
      <button class="primary-btn">Buscar</button>
      <p class="order-lookup-msg" role="status" aria-live="polite"></p>`;
    box.onsubmit=async e=>{
      e.preventDefault();
      const btn=box.querySelector("button"),msg=box.querySelector(".order-lookup-msg");
      btn.disabled=true;msg.className="order-lookup-msg";msg.textContent="Buscando...";
      try{
        const found=await apiFindOrder(box.order.value.trim(),box.dni.value.trim());
        if(found){msg.textContent=`Pedido ${found.id} encontrado. Ya aparece en tu lista.`;box.reset();renderOrdersList()}
        else{msg.classList.add("error");msg.textContent="No encontramos un pedido con ese número y DNI. Revisa los datos de tu comprobante."}
      }catch(err){console.warn(err);msg.classList.add("error");msg.textContent="No se pudo buscar ahora. Intenta de nuevo en un momento."}
      finally{btn.disabled=false}
    };
  }
  renderOrdersList();
  $("#ordersModal").classList.remove("hidden");
}
function closeAll(){closeCart();document.querySelectorAll(".modal").forEach(m=>m.classList.add("hidden"))}
