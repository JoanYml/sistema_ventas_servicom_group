// ============================================================
//  Panel → Pedidos → Envíos y recojo
//  Tarifas de envío por distrito, sucursales para recoger y monto
//  desde el que el envío es gratis. Solo el administrador las edita.
//  Tablas en Supabase: delivery_options y store_settings
//  (supabase/07_envios_checkout.sql).
// ============================================================
let deliveryDirty=false,deliverySaving=false;

function deliveryRow(o,kind){
  const isNew=!o;
  o=o||{id:"",name:"",price:0,detail:"",active:true,sort:0};
  const envio=kind==="envio";
  return `<tr data-id="${o.id}" data-kind="${kind}" class="${isNew?"delivery-new":""}">
    <td><input name="name" value="${escapeHTML(o.name)}" maxlength="80" placeholder="${envio?"Nuevo distrito":"Nueva sucursal"}" aria-label="${envio?"Distrito":"Sucursal"}"></td>
    ${envio
      ?`<td><input name="price" type="number" min="0" max="1000" step="0.10" value="${o.price}" aria-label="Tarifa en soles"></td>`
      :`<td><input name="detail" value="${escapeHTML(o.detail)}" maxlength="300" placeholder="Dirección · horario" aria-label="Dirección y horario"></td>`}
    <td><input name="active" type="checkbox" ${o.active?"checked":""} aria-label="Activo"></td>
    <td><input name="sort" type="number" min="0" max="999" step="1" value="${o.sort}" aria-label="Orden"></td>
    <td><div class="row-actions">${isNew
      ?`<button class="mini-btn" type="button" data-delivery-save>Agregar</button>`
      :`<button class="mini-btn" type="button" data-delivery-save>Guardar</button><button class="mini-btn danger" type="button" data-delivery-delete>Eliminar</button>`}</div></td>
  </tr>`;
}

function renderDeliverySettings(force){
  const card=$("#deliveryCard");
  if(!card)return;
  const isAdmin=staffRole==="admin";
  card.hidden=!isAdmin;
  if(!isAdmin)return;
  // No se redibuja mientras el administrador está editando
  if(!force&&(deliveryDirty||deliverySaving||card.contains(document.activeElement)))return;
  deliveryDirty=false;
  const body=card.querySelector(".delivery-body"),cfg=getDB().delivery;
  if(!cfg){
    body.innerHTML=`<p class="orders-caption">Para usar tarifas de envío y recojo, ejecuta <b>supabase/07_envios_checkout.sql</b> en el SQL Editor de Supabase y actualiza esta página.</p>`;
    return;
  }
  const list=kind=>cfg.options.filter(o=>o.kind===kind);
  body.innerHTML=`
    <form class="delivery-threshold" id="freeShippingForm">
      <label>Envío gratis desde (S/)<input name="amount" type="number" min="0" max="100000" step="0.10" value="${cfg.threshold}" required></label>
      <button class="secondary-btn">Guardar monto</button>
      <p class="orders-caption">Con un pedido igual o mayor a este monto, el envío a domicilio no se cobra. El recojo en sucursal siempre es gratis.</p>
    </form>
    <h3>Envío a domicilio por distrito</h3>
    <div class="table-wrap"><table class="delivery-table"><thead><tr><th>Distrito</th><th>Tarifa (S/)</th><th>Activo</th><th>Orden</th><th><span class="sr-only">Acciones</span></th></tr></thead>
      <tbody>${list("envio").map(o=>deliveryRow(o,"envio")).join("")}${deliveryRow(null,"envio")}</tbody></table></div>
    <h3>Recojo en sucursal</h3>
    <div class="table-wrap"><table class="delivery-table"><thead><tr><th>Sucursal</th><th>Dirección y horario</th><th>Activa</th><th>Orden</th><th><span class="sr-only">Acciones</span></th></tr></thead>
      <tbody>${list("recojo").map(o=>deliveryRow(o,"recojo")).join("")}${deliveryRow(null,"recojo")}</tbody></table></div>
    <p class="orders-caption">Las opciones inactivas no aparecen en la tienda. Los pedidos ya registrados conservan la tarifa con la que se compraron.</p>`;
}

function deliveryError(err){
  if(err?.code==="23505")return "Ya existe una opción con ese nombre.";
  if(err?.code==="23514")return "Revisa los datos: nombre de 1 a 80 caracteres y tarifa entre S/ 0 y S/ 1000.";
  return err?.message||"No se pudo guardar.";
}

async function afterDeliveryChange(message){
  await refreshDB();
  deliveryDirty=false;
  renderDeliverySettings(true);
  toast(message);
}

(function initDeliverySettings(){
  const card=$("#deliveryCard");
  if(!card)return;
  card.addEventListener("input",()=>{deliveryDirty=true});
  card.addEventListener("submit",async e=>{
    if(e.target.id!=="freeShippingForm")return;
    e.preventDefault();
    const btn=e.target.querySelector("button");btn.disabled=true;deliverySaving=true;
    try{await apiSaveFreeShipping(e.target.amount.value);await afterDeliveryChange("Monto de envío gratis guardado")}
    catch(err){console.error(err);toast(deliveryError(err))}
    finally{btn.disabled=false;deliverySaving=false}
  });
  card.addEventListener("click",async e=>{
    const save=e.target.closest("[data-delivery-save]"),del=e.target.closest("[data-delivery-delete]");
    if(!save&&!del)return;
    const tr=e.target.closest("tr"),id=Number(tr.dataset.id)||null,kind=tr.dataset.kind;
    const field=name=>tr.querySelector(`[name="${name}"]`);
    const name=field("name").value.trim();
    if(del){
      if(!confirm(`¿Eliminar «${name}»? Si solo quieres ocultarla, desmarca «Activo».`))return;
    }else if(!name){toast(kind==="envio"?"Escribe el nombre del distrito":"Escribe el nombre de la sucursal");field("name").focus();return}
    const btn=save||del;btn.disabled=true;deliverySaving=true;
    try{
      if(del){await apiDeleteDeliveryOption(id);await afterDeliveryChange("Opción eliminada")}
      else{
        await apiSaveDeliveryOption({id,kind,name,price:field("price")?.value||0,detail:field("detail")?.value||"",active:field("active").checked,sort:field("sort").value});
        await afterDeliveryChange(id?"Cambios guardados":"Opción agregada");
      }
    }catch(err){console.error(err);toast(deliveryError(err))}
    finally{btn.disabled=false;deliverySaving=false}
  });
})();
