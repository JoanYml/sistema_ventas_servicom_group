// ============================================================
//  Dashboard del panel
//  Datos: get_dashboard_report (supabase/dashboard.sql), según el
//  rango elegido. Cálculos de agrupación, pronóstico y reposición:
//  admin/panel/reporte.js
// ============================================================
const LOW_STOCK_LIMIT=10;
let dashboardLastSync=null;
let dashboardSyncError=false;
let dashboardProductSort="qty",dashboardShowAllProducts=false;

function dashboardDataUpdated(){dashboardLastSync=new Date();dashboardSyncError=false;renderDashboardSync()}
function renderDashboardSync(){
  const box=$("#dashboardSync");
  box.textContent=dashboardSyncError?"No se pudo actualizar · Vuelve a intentarlo":dashboardLastSync?`Actualizado ${dashboardLastSync.toLocaleTimeString("es-PE",{hour:"2-digit",minute:"2-digit",timeZone:DASHBOARD_TIMEZONE})} · cada 15 s`:"Esperando datos…";
  box.classList.toggle("sync-error",dashboardSyncError);
  $("#dashboardExport").disabled=!dashboardLastSync;
}

// ---------- Formatos ----------
function dashboardDate(day,opts={day:"numeric",month:"short"}){return new Date(day+"T12:00:00Z").toLocaleDateString("es-PE",{...opts,timeZone:"UTC"})}
function dashboardLongRange(from,to){
  const sameYear=from.slice(0,4)===to.slice(0,4);
  return from===to?dashboardDate(from,{day:"numeric",month:"short",year:"numeric"}):`${dashboardDate(from,sameYear?{day:"numeric",month:"short"}:{day:"numeric",month:"short",year:"numeric"})} – ${dashboardDate(to,{day:"numeric",month:"short",year:"numeric"})}`;
}
function dashboardGroupLabel(g,unit,long=false){
  if(unit==="month")return dashboardDate(g.from,{month:long?"long":"short",year:"numeric"});
  if(unit==="week")return long?`Semana del ${dashboardDate(g.from)} al ${dashboardDate(g.to)}`:dashboardDate(g.from);
  return dashboardDate(g.from,long?{weekday:"short",day:"numeric",month:"short"}:{day:"numeric",month:"short"});
}
function dashboardCompact(v){return new Intl.NumberFormat("es-PE",{notation:"compact",maximumFractionDigits:1}).format(v)}
function dashboardPct(v,digits=0){return `${v.toLocaleString("es-PE",{maximumFractionDigits:digits})}%`}
function dashboardEmpty(title,detail){return `<div class="dashboard-empty"><span aria-hidden="true">◇</span><b>${title}</b><p>${detail}</p></div>`}
function dashboardTrend(value,{neutral=false}={}){
  if(value===null)return '<span class="stat-trend neutral">Sin datos del período anterior</span>';
  const dir=value>0?"up":value<0?"down":"neutral";
  return `<span class="stat-trend ${neutral?"neutral":dir}">${value>0?"↗ +":value<0?"↘ ":"— "}${value.toLocaleString("es-PE",{maximumFractionDigits:1})}% <span>vs. período anterior</span></span>`;
}

// ---------- Rango de fechas ----------
function dashboardToday(){return dashboardDay(new Date())}
function syncDashboardRangeInputs(){
  const r=adminDashboardRange;if(!r)return;
  $("#dashboardPreset").value=r.preset||"custom";
  $("#dashboardFrom").value=r.from;$("#dashboardTo").value=r.to;
  $("#dashboardFrom").max=$("#dashboardTo").max=dashboardToday();
}
async function applyDashboardRange(range){
  const today=dashboardToday();
  adminDashboardRange=normalizeDashboardRange(range,today);
  saveDashboardRange(adminDashboardRange);
  syncDashboardRangeInputs();
  const btn=$("#dashboardApply");btn.disabled=true;
  $(".dashboard").classList.add("is-loading");
  try{await reloadDashboardReport();dashboardDataUpdated();renderDashboard()}
  catch(err){console.error(err);dashboardSyncError=true;renderDashboardSync();toast("No se pudo cargar ese período. Inténtalo de nuevo.")}
  finally{btn.disabled=false;$(".dashboard").classList.remove("is-loading")}
}
function initDashboardRange(){
  $("#dashboardPreset").innerHTML=DASH_PRESETS.map(p=>`<option value="${p.id}">${p.label}</option>`).join("");
  adminDashboardRange=loadDashboardRange(dashboardToday());
  syncDashboardRangeInputs();
  $("#dashboardPreset").onchange=e=>{
    const id=e.target.value;
    if(id==="custom"){$("#dashboardFrom").focus();return}
    applyDashboardRange({preset:id,...dashboardPresetRange(id,dashboardToday())});
  };
  const markCustom=()=>{$("#dashboardPreset").value="custom"};
  $("#dashboardFrom").oninput=markCustom;$("#dashboardTo").oninput=markCustom;
  $("#dashboardRangeForm").onsubmit=e=>{
    e.preventDefault();
    const from=$("#dashboardFrom").value,to=$("#dashboardTo").value;
    if(!from||!to)return toast("Elige la fecha inicial y la final");
    if(from>to)return toast("La fecha inicial debe ser anterior o igual a la final");
    applyDashboardRange({preset:$("#dashboardPreset").value,from,to});
  };
}

// ---------- Secciones ----------
function renderDashboardCaption(m){
  $("#dashboardCaption").textContent=`${dashboardLongRange(m.from,m.to)} · ${m.days} ${m.days===1?"día":"días"} · se compara con ${dashboardLongRange(m.prevFrom,m.prevTo)}. Ventas en soles, hora de Perú. Los pagos de esta tienda son simulados.`;
}
function renderStats(m){
  const k=m.kpi;
  const card=(label,icon,value,trend,extra="")=>`<div class="stat"><div class="stat-heading"><small>${label}</small><span aria-hidden="true">${icon}</span></div><strong>${value}</strong>${trend}${extra}</div>`;
  $("#stats").innerHTML=
    card("Ventas","S/",money(k.revenue),dashboardTrend(k.revenueChange),k.shipping?`<span class="stat-note">Incluye ${money(k.shipping)} de envíos</span>`:"")+
    card("Pedidos","▤",k.orders.toLocaleString("es-PE"),dashboardTrend(k.ordersChange))+
    card("Ticket promedio","↗",money(k.ticket),dashboardTrend(k.ticketChange))+
    card("Unidades vendidas","▦",`${k.units.toLocaleString("es-PE")} <em>uds.</em>`,dashboardTrend(k.unitsChange))+
    card("Compras a proveedores","⇣",money(k.purchases),m.financeInstalled?dashboardTrend(k.purchasesChange,{neutral:true}):'<span class="stat-trend neutral">Contabilidad no instalada</span>')+
    card("Ventas − compras","=",money(k.balance),dashboardTrend(k.balanceChange),'<span class="stat-note">No es la utilidad contable</span>');
}
function renderDashboardAlerts(m){
  const out=m.lowStock.filter(p=>dashboardNumber(p.stock)===0).length,inv=m.inventory;
  const canProducts=staffCan('productos');
  $("#dashboardAlerts").innerHTML=`
    ${staffCan('pedidos')?`<a href="#pedidos" class="dashboard-alert">`:`<div class="dashboard-alert">`}<span class="alert-symbol" aria-hidden="true">▤</span><div><b>${m.pending} ${m.pending===1?"pedido pendiente":"pedidos pendientes"}</b><small>Por preparar o entregar${staffCan('pedidos')?" · Ver pedidos →":""}</small></div>${staffCan('pedidos')?"</a>":"</div>"}
    ${canProducts?`<button type="button" class="dashboard-alert ${m.lowStock.length?"warning":""}" data-dashboard-stock>`:`<div class="dashboard-alert ${m.lowStock.length?"warning":""}">`}<span class="alert-symbol" aria-hidden="true">${m.lowStock.length?"!":"✓"}</span><div><b>${m.lowStock.length?`${m.lowStock.length} productos por reponer`:"Inventario sin alertas"}</b><small>${out} agotados${canProducts?" · Revisar stock →":""}</small></div>${canProducts?"</button>":"</div>"}
    <div class="dashboard-alert"><span class="alert-symbol" aria-hidden="true">S/</span><div><b>${money(inv.inventoryValue||0)}</b><small>${dashboardNumber(inv.units).toLocaleString("es-PE")} uds. en stock · ${inv.active||0} de ${inv.productCount||0} productos activos</small></div></div>`;
  const stockBtn=$("[data-dashboard-stock]");if(stockBtn)stockBtn.onclick=openDashboardLowStock;
}

// Ventas y compras en el tiempo, con el período anterior como referencia
function renderSalesChart(m){
  const unitName={day:"por día",week:"por semana",month:"por mes"}[m.unit];
  $("#salesTitle").textContent=`Ventas ${unitName}`;
  $("#salesRange").textContent=`${dashboardLongRange(m.from,m.to)} · línea punteada: período anterior`;
  if(!m.kpi.orders&&!m.kpi.purchases){$("#salesChart").innerHTML=dashboardEmpty("Sin ventas en este período","Elige otro rango de fechas para ver la evolución.");return}
  const G=m.groups,P=m.previousGroups,n=G.length;
  const w=680,h=240,left=58,right=14,top=16,bottom=34;
  const max=Math.max(1,...G.map(g=>g.total),...P.map(g=>g.total),...G.map(g=>g.purchases));
  const slot=(w-left-right)/n,x=i=>left+slot*(i+0.5),y=v=>h-bottom-v/max*(h-top-bottom);
  const line=arr=>arr.map((g,i)=>`${x(i)},${y(g.total)}`).join(" ");
  const ticks=[0,1,2,3].map(i=>{const v=max*i/3,at=y(v);return `<line x1="${left}" x2="${w-right}" y1="${at}" y2="${at}" class="chart-grid"/><text x="${left-8}" y="${at+4}" text-anchor="end">${dashboardCompact(v)}</text>`}).join("");
  const labelIdx=[...new Set([0,Math.floor((n-1)/2),n-1])];
  const labels=labelIdx.map(i=>`<text x="${x(i)}" y="${h-10}" text-anchor="${n===1?"middle":i===0?"start":i===n-1?"end":"middle"}">${escapeHTML(dashboardGroupLabel(G[i],m.unit))}</text>`).join("");
  const barW=Math.max(2,Math.min(18,slot*0.45));
  const bars=G.map((g,i)=>g.purchases?`<rect class="purchase-bar" x="${x(i)-barW/2}" y="${y(g.purchases)}" width="${barW}" height="${h-bottom-y(g.purchases)}" rx="2"/>`:"").join("");
  const hits=G.map((g,i)=>`<rect class="chart-hit" x="${left+slot*i}" y="${top}" width="${slot}" height="${h-top-bottom}"><title>${escapeHTML(`${dashboardGroupLabel(g,m.unit,true)}\nVentas: ${money(g.total)} · ${g.count} pedidos${g.purchases?`\nCompras: ${money(g.purchases)}`:""}${P[i]?`\nPeríodo anterior: ${money(P[i].total)}`:""}`)}</title></rect>`).join("");
  const single=n===1;
  $("#salesChart").innerHTML=`<div class="sales-chart-total"><strong>${money(m.kpi.revenue)}</strong><span>${m.kpi.previousRevenue?`frente a ${money(m.kpi.previousRevenue)} del período anterior`:"en pedidos registrados"}</span></div>
    <svg class="sales-svg" viewBox="0 0 ${w} ${h}" role="img" aria-labelledby="salesChartTitle salesChartDesc"><title id="salesChartTitle">Ventas ${unitName} en soles</title><desc id="salesChartDesc">${escapeHTML(`${money(m.kpi.revenue)} entre ${dashboardLongRange(m.from,m.to)}. Los importes de cada ${m.unit==="day"?"día":m.unit==="week"?"semana":"mes"} están en la tabla de datos.`)}</desc>
      <defs><linearGradient id="salesArea" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" class="sales-area-top"/><stop offset="100%" class="sales-area-bottom"/></linearGradient></defs>
      ${ticks}${bars}
      ${P.length>1&&!single?`<polyline points="${line(P.slice(0,n))}" class="previous-line"/>`:""}
      ${single?"":`<polygon points="${x(0)},${h-bottom} ${line(G)} ${x(n-1)},${h-bottom}" fill="url(#salesArea)"/><polyline points="${line(G)}" class="sales-line"/>`}
      ${n<=62?G.map((g,i)=>`<circle cx="${x(i)}" cy="${y(g.total)}" r="${single?6:3.5}" class="sales-point"/>`).join(""):""}
      ${labels}${hits}
    </svg>
    <div class="chart-legend"><span><i class="key-sales"></i>Ventas</span><span><i class="key-previous"></i>Período anterior</span>${m.kpi.purchases?'<span><i class="key-purchases"></i>Compras</span>':""}</div>
    <details class="chart-data"><summary>Ver datos (${n} ${m.unit==="day"?"días":m.unit==="week"?"semanas":"meses"})</summary><div class="chart-data-scroll"><table><caption class="sr-only">Ventas, pedidos y compras ${unitName}</caption><thead><tr><th>${m.unit==="day"?"Fecha":m.unit==="week"?"Semana":"Mes"}</th><th>Pedidos</th><th>Unidades</th><th>Ventas</th><th>Compras</th></tr></thead><tbody>${G.map(g=>`<tr><td>${escapeHTML(dashboardGroupLabel(g,m.unit,true))}</td><td>${g.count}</td><td>${g.units}</td><td>${money(g.total)}</td><td>${g.purchases?money(g.purchases):"—"}</td></tr>`).join("")}</tbody></table></div></details>`;
}
function renderOrderStatusChart(m){
  const count=m.statuses.reduce((s,x)=>s+x.count,0);
  if(!count){$("#orderStatusChart").innerHTML=dashboardEmpty("Sin pedidos que mostrar","La distribución aparece cuando hay pedidos en el período.");return}
  let offset=0;
  const segments=m.statuses.map((s,i)=>{const pct=s.count/count*100;const c=`<circle class="status-color-${i}" cx="70" cy="70" r="54" fill="none" stroke-width="15" pathLength="100" stroke-dasharray="${pct} ${100-pct}" stroke-dashoffset="${-offset}"/>`;offset+=pct;return c}).join("");
  $("#orderStatusChart").innerHTML=`<div class="status-chart"><svg viewBox="0 0 140 140" role="img" aria-label="Distribución de ${count} pedidos por estado"><g transform="rotate(-90 70 70)">${segments}</g><text x="70" y="68" text-anchor="middle" class="donut-value">${count}</text><text x="70" y="87" text-anchor="middle" class="donut-label">pedidos</text></svg><ul class="status-legend">${m.statuses.map((s,i)=>`<li><span class="status-dot status-color-${i}"></span><span>${s.name}</span><b>${s.count}</b><small>${Math.round(s.count/count*100)}%</small></li>`).join("")}</ul></div>`;
}

// Pronóstico filtrable: plazo, categoría, producto y medida (soles o unidades)
const DASH_FORECAST_KEY="servicom_dashboard_forecast";
let dashboardForecastFilter=(()=>{try{return{horizon:30,category:"all",product:"all",metric:"revenue",...JSON.parse(localStorage.getItem(DASH_FORECAST_KEY)||"{}")}}catch{return{horizon:30,category:"all",product:"all",metric:"revenue"}}})();
function saveForecastFilter(){try{localStorage.setItem(DASH_FORECAST_KEY,JSON.stringify(dashboardForecastFilter))}catch{}}
function forecastValue(v,metric){return metric==="units"?`${Math.round(v).toLocaleString("es-PE")} ${Math.round(v)===1?"unidad":"unidades"}`:money(v)}
function renderForecastFilters(m,catalog){
  const f=dashboardForecastFilter,cats=[...new Set(catalog.map(p=>p.category))].sort((a,b)=>a.localeCompare(b,"es"));
  if(f.category!=="all"&&!cats.includes(f.category))f.category="all";
  const products=catalog.filter(p=>f.category==="all"||p.category===f.category);
  if(f.product!=="all"&&!products.some(p=>p.id===String(f.product)))f.product="all";
  if(!DASH_HORIZONS.includes(Number(f.horizon)))f.horizon=30;
  $("#forecastFilters").innerHTML=`
    <label>Plazo<select data-forecast="horizon">${DASH_HORIZONS.map(h=>`<option value="${h}" ${h===Number(f.horizon)?"selected":""}>Próximos ${h} días</option>`).join("")}</select></label>
    <label>Categoría<select data-forecast="category"><option value="all">Todas</option>${cats.map(c=>`<option value="${escapeHTML(c)}" ${c===f.category?"selected":""}>${escapeHTML(c)}</option>`).join("")}</select></label>
    <label>Producto<select data-forecast="product"><option value="all">${f.category==="all"?"Todos":"Toda la categoría"}</option>${products.map(p=>`<option value="${escapeHTML(p.id)}" ${p.id===String(f.product)?"selected":""}>${escapeHTML(p.name)}</option>`).join("")}</select></label>
    <div class="segmented" role="group" aria-label="Medida del pronóstico"><button type="button" data-forecast-metric="revenue" aria-pressed="${f.metric!=="units"}">Soles</button><button type="button" data-forecast-metric="units" aria-pressed="${f.metric==="units"}">Unidades</button></div>`;
  $("#forecastFilters").querySelectorAll("[data-forecast]").forEach(sel=>sel.onchange=()=>{
    const k=sel.dataset.forecast;
    dashboardForecastFilter[k]=k==="horizon"?Number(sel.value):sel.value;
    if(k==="category")dashboardForecastFilter.product="all";
    saveForecastFilter();renderForecast(m);
  });
  $("#forecastFilters").querySelectorAll("[data-forecast-metric]").forEach(btn=>btn.onclick=()=>{dashboardForecastFilter.metric=btn.dataset.forecastMetric;saveForecastFilter();renderForecast(m)});
}
function renderForecast(m){
  const box=$("#forecast"),filter=dashboardForecastFilter;
  const {main:f,other,metric,catalog}=forecastForFilter(m,{...filter,horizon:Number(filter.horizon)});
  renderForecastFilters(m,catalog);
  const scope=filter.product!=="all"?catalog.find(p=>p.id===String(filter.product))?.name:filter.category!=="all"?`categoría ${filter.category}`:"toda la tienda";
  if(!f.ok){box.innerHTML=dashboardEmpty(`Aún no se puede estimar para ${escapeHTML(scope||"esta selección")}`,f.reason);return}
  const fmt=v=>forecastValue(v,metric),h=f.horizon;
  const conf={alta:"Confianza alta: hay varias semanas de ventas parejas.",media:"Confianza media: las ventas varían de una semana a otra.",baja:"Confianza baja: hay pocas semanas de datos o las ventas cambian mucho."}[f.confidence];
  const all=[...f.weeks.map(w=>({...w,kind:"actual"})),...f.ahead.map(w=>({...w,kind:"forecast"}))];
  const w=560,ht=200,left=48,right=10,top=12,bottom=30,n=all.length;
  const max=Math.max(metric==="units"?1:1,...all.map(x=>x.high??x.total));
  const slot=(w-left-right)/n,bw=Math.min(26,slot*0.62),x=i=>left+slot*i+(slot-bw)/2,y=v=>ht-bottom-v/max*(ht-top-bottom);
  const tick=v=>metric==="units"?Math.round(v).toLocaleString("es-PE"):dashboardCompact(v);
  const ticks=[0,1,2].map(i=>{const v=max*i/2,at=y(v);return `<line x1="${left}" x2="${w-right}" y1="${at}" y2="${at}" class="chart-grid"/><text x="${left-6}" y="${at+4}" text-anchor="end">${tick(v)}</text>`}).join("");
  const bars=all.map((b,i)=>`<g><rect class="${b.kind==="actual"?"forecast-actual":"forecast-next"}" x="${x(i)}" y="${y(b.total)}" width="${bw}" height="${Math.max(1,ht-bottom-y(b.total))}" rx="3"/>${b.kind==="forecast"?`<line class="forecast-whisker" x1="${x(i)+bw/2}" x2="${x(i)+bw/2}" y1="${y(b.high)}" y2="${y(b.low)}"/>`:""}<title>${escapeHTML(`${b.kind==="actual"?"Semana":"Pronóstico, semana"} del ${dashboardDate(b.from)} al ${dashboardDate(b.to)}: ${fmt(b.total)}${b.kind==="forecast"?` (entre ${fmt(b.low)} y ${fmt(b.high)})`:""}`)}</title></g>`).join("");
  const split=left+slot*f.weeks.length;
  const trend=f.trendPct===null?"":`<span class="stat-trend ${f.trendPct>0?"up":f.trendPct<0?"down":"neutral"}">${f.trendPct>0?"↗ +":f.trendPct<0?"↘ ":"— "}${f.trendPct.toLocaleString("es-PE",{maximumFractionDigits:1})}% <span>vs. últimos ${h} días (${fmt(f.last)})</span></span>`;
  const otherText=other.ok?(metric==="units"?`≈ ${money(other.next.total)}`:`≈ ${forecastValue(other.next.total,"units")}`):"";
  const extra=[otherText,metric!=="units"&&f.next.orders?`unos ${f.next.orders} pedidos`:""].filter(Boolean).join(" · ");
  const idle=f.idleDays>=7?` No hubo ventas en ${f.idleDays>=14?`las últimas ${Math.floor(f.idleDays/7)} semanas`:"la última semana"}${f.idleDays%7&&f.idleDays<14?"":""}, y eso baja la estimación.`:"";
  box.innerHTML=`<div class="forecast-layout">
    <div class="forecast-figures">
      <div class="forecast-figure"><small>${metric==="units"?"Unidades esperadas":"Ventas esperadas"} · próximos ${h} días · ${escapeHTML(scope)}</small><strong>${fmt(f.next.total)}</strong><span class="forecast-range">Entre ${fmt(f.next.low)} y ${fmt(f.next.high)}${extra?` · ${extra}`:""}</span>${trend}</div>
      <div class="forecast-figure"><small>Cierre estimado de ${escapeHTML(f.month.label)}</small><strong>${fmt(f.month.total)}</strong><span class="forecast-range">${fmt(f.month.actual)} hasta hoy${f.month.restDays?` + ${fmt(f.month.rest)} estimados en ${f.month.restDays} ${f.month.restDays===1?"día":"días"}`:""}</span></div>
      <p class="forecast-note"><span class="confidence-pill ${f.confidence}">Confianza ${f.confidence}</span> ${conf}${idle}</p>
    </div>
    <div class="forecast-chart"><svg viewBox="0 0 ${w} ${ht}" role="img" aria-label="Últimas ${f.weeks.length} semanas y pronóstico de las próximas ${f.ahead.length}">${ticks}<line class="forecast-split" x1="${split}" x2="${split}" y1="${top}" y2="${ht-bottom}"/>${bars}<text x="${left}" y="${ht-8}">${escapeHTML(dashboardDate(f.weeks[0].from))}</text><text x="${Math.min(split+4,w-120)}" y="${ht-8}">Próximas semanas</text></svg>
      <div class="chart-legend"><span><i class="key-actual"></i>${metric==="units"?"Unidades por semana":"Ventas por semana"}</span><span><i class="key-forecast"></i>Pronóstico (con margen)</span></div></div>
  </div>
  <p class="forecast-method">Cómo se calcula: con las ventas semanales del último año de ${escapeHTML(scope)} (pesan más las 4 más recientes) y la tendencia de hasta 12 semanas. Cuenta el importe de los productos, sin envíos, y no depende del rango elegido arriba. El margen muestra dónde caería la venta 8 de cada 10 veces según los aciertos del método en semanas pasadas.</p>`;
}

// Productos más vendidos
function renderTopProducts(m){
  const list=[...m.products].sort((a,b)=>dashboardProductSort==="revenue"?b.revenue-a.revenue||b.qty-a.qty:b.qty-a.qty||b.revenue-a.revenue);
  document.querySelectorAll("[data-product-sort]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.productSort===dashboardProductSort)));
  if(!list.length){$("#topProducts").innerHTML=dashboardEmpty("Sin productos vendidos en este período","Elige otro rango de fechas.");return}
  const totalRevenue=list.reduce((s,p)=>s+p.revenue,0),totalQty=list.reduce((s,p)=>s+p.qty,0);
  const limit=window.innerWidth<700?5:10,shown=dashboardShowAllProducts?list:list.slice(0,limit);
  const max=Math.max(...list.map(p=>dashboardProductSort==="revenue"?p.revenue:p.qty),1);
  $("#topProducts").innerHTML=`<div class="table-wrap"><table class="ranking-table"><thead><tr><th>Producto</th><th>Unidades</th><th>Ventas</th><th>Participación</th></tr></thead><tbody>${shown.map((p,i)=>{
    const val=dashboardProductSort==="revenue"?p.revenue:p.qty,share=dashboardProductSort==="revenue"?(totalRevenue?p.revenue/totalRevenue*100:0):(totalQty?p.qty/totalQty*100:0);
    return `<tr><td><div class="ranking-product"><span class="ranking-number">${i+1}</span><div><b>${escapeHTML(p.name)}</b><span class="order-cell-secondary">${escapeHTML(p.category)} · ${p.orders} ${p.orders===1?"pedido":"pedidos"}</span></div></div></td><td>${p.qty.toLocaleString("es-PE")}</td><td>${money(p.revenue)}</td><td><div class="share-cell"><div class="bar-track"><div class="bar-fill" style="width:${val/max*100}%"></div></div><small>${dashboardPct(share,1)}</small></div></td></tr>`}).join("")}</tbody></table></div>
    <div class="ranking-foot">${list.length>limit?`<button type="button" class="dashboard-link" id="toggleAllProducts">${dashboardShowAllProducts?`Ver solo los ${limit} primeros`:`Ver los ${list.length} productos`}</button>`:"<span></span>"}<button type="button" class="dashboard-link" id="exportProducts">↓ Exportar productos</button></div>
    ${m.unsold.length?`<p class="empty-note">${m.unsold.length} ${m.unsold.length===1?"producto activo no tuvo":"productos activos no tuvieron"} ventas en este período: ${m.unsold.slice(0,4).map(p=>escapeHTML(p.name)).join(", ")}${m.unsold.length>4?"…":""}</p>`:""}`;
  const toggle=$("#toggleAllProducts");if(toggle)toggle.onclick=()=>{dashboardShowAllProducts=!dashboardShowAllProducts;renderTopProducts(m)};
  $("#exportProducts").onclick=()=>downloadCSV(`productos-${m.from}-${m.to}.csv`,[["Producto","Categoría","Unidades","Ventas (PEN)","Pedidos"],...list.map(p=>[p.name,p.category,p.qty,p.revenue.toFixed(2),p.orders])]);
}
function renderCategorySales(m){
  if(!m.categories.length){$("#categorySales").innerHTML=dashboardEmpty("Sin ventas por categoría","Aparecerán cuando haya ventas en el período.");return}
  const max=Math.max(...m.categories.map(c=>c.revenue),1);
  $("#categorySales").innerHTML=m.categories.map(c=>`<div class="inventory-bar-row"><div><b>${escapeHTML(c.name)}</b><span>${money(c.revenue)} <small>· ${dashboardPct(c.share)} · ${c.qty} uds.</small></span></div><div class="bar-track"><div class="bar-fill" style="width:${c.revenue/max*100}%"></div></div></div>`).join("");
}
function renderWeekdays(m){
  const rows=m.weekdays,max=Math.max(...rows.map(r=>r.avg),0);
  if(!max){$("#weekdayChart").innerHTML=dashboardEmpty("Sin ventas en este período","Elige un rango con pedidos.");return}
  const best=rows.reduce((a,b)=>b.avg>a.avg?b:a);
  $("#weekdayChart").innerHTML=`<p class="weekday-best">Tu mejor día es el <b>${best.name.toLowerCase()}</b>: ${money(best.avg)} en promedio.</p>`+rows.map(r=>`<div class="inventory-bar-row weekday-row ${r===best?"best":""}"><div><b>${r.name}</b><span>${money(r.avg)} <small>· ${r.days?(r.count/r.days).toLocaleString("es-PE",{maximumFractionDigits:1}):0} pedidos/día</small></span></div><div class="bar-track"><div class="bar-fill" style="width:${r.avg/max*100}%"></div></div></div>`).join("")+(m.days<14?'<p class="empty-note">Con menos de dos semanas el promedio puede no ser representativo.</p>':"");
}
function renderPurchases(m){
  const box=$("#purchasesCard"),k=m.kpi,link=staffCan('contabilidad')?'<a class="dashboard-link" href="#contabilidad">Ir a Contabilidad →</a>':"";
  if(!m.financeInstalled){box.innerHTML=dashboardEmpty("Contabilidad no instalada","Ejecuta los scripts de contabilidad para comparar compras con ventas.");return}
  if(!k.purchases){box.innerHTML=dashboardEmpty("Sin compras registradas en este período",`Registra tus compras a proveedores en Contabilidad → Ventas y compras para ver aquí cuánto gastas frente a lo que vendes. ${link}`);return}
  const max=Math.max(...m.purchasesByAccount.map(a=>a.total),1),ratio=k.revenue?k.purchases/k.revenue*100:null;
  box.innerHTML=`<div class="purchase-summary"><div><small>Compras</small><strong>${money(k.purchases)}</strong></div><div><small>Ventas</small><strong>${money(k.revenue)}</strong></div><div><small>Diferencia</small><strong class="${k.balance<0?"negative":""}">${money(k.balance)}</strong></div></div>
    ${ratio!==null?`<p class="weekday-best">Por cada S/ 100 vendidos se compraron <b>${money(ratio)}</b>.</p>`:""}
    ${m.purchasesByAccount.map(a=>`<div class="inventory-bar-row"><div><b>${escapeHTML(a.account)}</b><span>${money(a.total)}</span></div><div class="bar-track"><div class="bar-fill purchase-fill" style="width:${a.total/max*100}%"></div></div></div>`).join("")}
    <div class="ranking-foot"><span class="empty-note">Compras registradas en Contabilidad, sin las anuladas.</span>${link}</div>`;
}
function renderRestock(m){
  const list=m.restock.filter(p=>p.level!=="ok").slice(0,8);
  const label={out:"Agotado",urgent:"Urgente",soon:"Pronto"};
  if(!list.length){$("#restock").innerHTML=dashboardEmpty("Nada urgente por comprar","Con el ritmo de ventas actual, todo el stock alcanza para más de 30 días.");return}
  const perWeek=d=>{const v=d*7;return v>=1?`${v.toLocaleString("es-PE",{maximumFractionDigits:1})} por semana`:`${(d*30).toLocaleString("es-PE",{maximumFractionDigits:1})} por mes`};
  $("#restock").innerHTML=`<div class="table-wrap"><table class="restock-table"><thead><tr><th>Producto</th><th>Stock</th><th>Se vende</th><th>Alcanza para</th><th>Comprar</th>${staffCan('productos')?'<th><span class="sr-only">Acciones</span></th>':""}</tr></thead><tbody>${list.map(p=>`<tr><td><b>${escapeHTML(p.name)}</b><span class="order-cell-secondary">${escapeHTML(p.category)}</span></td><td>${p.stock}</td><td>${perWeek(p.daily)}</td><td><span class="restock-pill ${p.level}">${p.level==="out"?label.out:`${Math.floor(p.cover)} días · ${label[p.level]}`}</span></td><td><b>${p.suggested}</b> uds.</td>${staffCan('productos')?`<td><button class="mini-btn restock-btn" type="button" data-restock="${escapeHTML(p.id)}" data-suggested="${p.suggested}">Reponer →</button></td>`:""}</tr>`).join("")}</tbody></table></div>
    <p class="empty-note">Sugerido para cubrir 30 días de ventas más 7 de reserva, según lo vendido en los últimos 30 y 90 días${m.forecast.ok&&m.forecast.trendPct!==null?` y la tendencia del pronóstico (${m.forecast.trendPct>0?"+":""}${m.forecast.trendPct.toLocaleString("es-PE",{maximumFractionDigits:0})}%)`:""}.</p>`;
  document.querySelectorAll("[data-restock]").forEach(b=>b.onclick=()=>openRestock(Number(b.dataset.restock),Number(b.dataset.suggested)));
}
// Lleva a Productos con el producto filtrado y su stock listo para actualizar
function openRestock(id,suggested){
  if(!staffCan('productos'))return;
  const p=getDB().products.find(x=>x.id===id);
  if(!p)return toast("Ese producto ya no está en el catálogo");
  clearProductFilters();$("#filterName").value=p.name;renderProductsTable();
  location.hash="productos";showView("productos");
  const box=$("#restockNotice");
  box.hidden=false;
  box.innerHTML=`<div><b>Reposición de ${escapeHTML(p.name)}</b><p>Stock actual: ${p.stock} uds. Sugerido comprar: <b>${suggested} uds.</b> Cuando llegue la mercadería, escribe el nuevo stock en la tabla o súmalo con el botón.</p></div>
    <div class="restock-notice-actions">${suggested>0?`<button class="primary-btn" type="button" id="restockAdd">Recibí ${suggested}: stock a ${p.stock+suggested}</button>`:""}${staffCan('contabilidad')?'<a class="secondary-btn" href="#contabilidad">Registrar la compra</a>':""}<button class="ghost-btn" type="button" id="restockClose">Cerrar</button></div>`;
  $("#restockClose").onclick=()=>{box.hidden=true;box.innerHTML=""};
  const add=$("#restockAdd");
  if(add)add.onclick=async()=>{
    const current=getDB().products.find(x=>x.id===id);
    if(!current)return;
    if(!confirm(`¿Sumar ${suggested} unidades a «${current.name}»? El stock pasará de ${current.stock} a ${current.stock+suggested}.`))return;
    add.disabled=true;
    await updateProduct(id,"stock",current.stock+suggested);
    box.hidden=true;box.innerHTML="";
  };
  requestAnimationFrame(()=>{
    const row=document.querySelector(`#productsTable tr[data-product-id="${id}"]`);
    if(!row)return;
    row.classList.add("row-highlight");
    row.scrollIntoView({behavior:"smooth",block:"center"});
    const input=row.querySelector(".stock-cell input");
    if(input){input.focus({preventScroll:true});input.select()}
    setTimeout(()=>row.classList.remove("row-highlight"),2600);
  });
}
function renderRecentOrders(m){
  const title=$('#dashboardRecentTitle'),note=$('#dashboardRecentNote');
  if(!m.owner){
    title.textContent='Actividad reciente';note.textContent='Últimos 5 días con pedidos del período.';
    const days=m.series.filter(d=>d.count>0).slice(-5).reverse();
    $('#recentOrders').innerHTML=days.length?days.map(d=>`<div class="mini-row"><div><b>${dashboardDate(d.day)}</b><div class="order-detail">${d.count} pedidos registrados</div></div><b>${money(d.total)}</b></div>`).join(''):dashboardEmpty('Sin actividad','No hay pedidos en este período.');return;
  }
  title.textContent='Últimos pedidos';note.textContent='Los 5 más recientes del período.';
  $("#recentOrders").innerHTML=m.recent.length?m.recent.map(o=>`<div class="mini-row"><div><b>${escapeHTML(o.id)}</b><div class="order-detail">${escapeHTML(o.customer||"Cliente")} · ${dashboardDate(dashboardDay(o.date))}</div></div><div class="mini-row-end"><b>${money(o.total)}</b><span class="status-pill">${escapeHTML(o.status)}</span></div></div>`).join(""):dashboardEmpty("No hay pedidos en este período","Elige otro rango de fechas.");
}
function renderLowStock(m){
  const list=m.lowStock.slice(0,5);
  $("#lowStock").innerHTML=list.length?list.map(p=>`<div class="mini-row"><div class="inventory-name"><b>${escapeHTML(p.name)}</b><div class="order-detail">${escapeHTML(p.category)}${p.active?"":" · Inactivo"}</div></div><span class="stock-pill ${p.stock===0?"out":""}">${p.stock===0?"Agotado":p.stock+" uds."}</span>${staffCan('productos')?`<button class="mini-btn" type="button" data-edit-stock="${escapeHTML(p.id)}">Editar</button>`:''}</div>`).join("")+(m.lowStock.length>5?`<p class="empty-note">Y ${m.lowStock.length-5} más.${staffCan('productos')?' Usa «Gestionar» para verlos todos.':''}</p>`:""):dashboardEmpty("Stock en buen estado","Ningún producto tiene 10 unidades o menos.");
  document.querySelectorAll("[data-edit-stock]").forEach(b=>b.onclick=()=>editProduct(Number(b.dataset.editStock)));
}
function renderCategorySummary(m){
  const cats=m.stockCategories,max=Math.max(1,...cats.map(r=>dashboardNumber(r.stock)));
  $("#categorySummary").innerHTML=cats.length?cats.map(r=>`<div class="inventory-bar-row"><div><b>${escapeHTML(r.name)}</b><span>${r.stock} uds. <small>· ${r.count} prod.</small></span></div><div class="bar-track"><div class="bar-fill" style="width:${dashboardNumber(r.stock)/max*100}%"></div></div></div>`).join(""):dashboardEmpty("Sin inventario registrado","Añade tu primer producto para comenzar.");
}

let dashboardModel=null;
function renderDashboard(){
  const report=getDB().dashboard;
  if(!report||report.error){
    const missing=report?.error&&["PGRST202","42883"].includes(report.error.code);
    $("#dashboardBody").hidden=true;
    $("#dashboardMessage").hidden=false;
    $("#dashboardMessage").innerHTML=dashboardEmpty(missing?"Falta activar el dashboard por fechas":"No se pudo cargar el dashboard",missing?"Ejecuta supabase/dashboard.sql en el SQL Editor de Supabase y actualiza esta página.":(report?.error?.message||"Comprueba la conexión y pulsa «Actualizar»."));
    renderDashboardSync();return;
  }
  $("#dashboardBody").hidden=false;$("#dashboardMessage").hidden=true;
  const m=dashboardModel=buildDashboardModel(report);
  renderDashboardCaption(m);renderStats(m);renderDashboardAlerts(m);renderSalesChart(m);renderOrderStatusChart(m);
  renderForecast(m);renderTopProducts(m);renderCategorySales(m);renderWeekdays(m);renderPurchases(m);
  renderRestock(m);renderRecentOrders(m);renderLowStock(m);renderCategorySummary(m);renderDashboardSync();
}
function render(){if(staffCan('dashboard'))renderDashboard();if(staffCan('productos'))renderProductsTable();if(staffCan('pedidos')){renderOrdersTable();updateOrdersBadge();renderDeliverySettings()}else $('#ordersBadge').textContent=''}
function openDashboardLowStock(){
  if(!staffCan('productos'))return;
  clearProductFilters();$("#filterStock").value="low";renderProductsTable();location.hash="productos";showView("productos");
}

// ---------- Exportar ----------
function csvText(rows){
  const cell=v=>'"'+String(v??"").replace(/^[=+\-@\t\r]/,"'$&").replace(/"/g,'""')+'"';
  return "﻿"+rows.map(row=>row.map(cell).join(",")).join("\r\n");
}
function downloadCSV(name,rows){
  const url=URL.createObjectURL(new Blob([csvText(rows)],{type:"text/csv;charset=utf-8;"})),a=document.createElement("a");
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
// Listado de pedidos (lo usa Pedidos → Exportar CSV)
function dashboardCSV(m){
  return csvText([["Pedido","Fecha (Perú)","Estado","Total (PEN)"],...m.orders.map(o=>[o.id,new Date(o.date).toLocaleString("es-PE",{timeZone:DASHBOARD_TIMEZONE}),o.status,dashboardNumber(o.total).toFixed(2)])]);
}

initDashboardRange();
$("#dashboardLowStock").onclick=openDashboardLowStock;
$("#dashboardNewProduct").onclick=()=>$("#addProduct").click();
document.querySelectorAll("[data-product-sort]").forEach(b=>b.onclick=()=>{dashboardProductSort=b.dataset.productSort;if(dashboardModel)renderTopProducts(dashboardModel)});
$("#dashboardRefresh").onclick=async()=>{
  if(!staffCan('dashboard'))return;
  const btn=$("#dashboardRefresh");btn.disabled=true;btn.textContent="Actualizando…";
  try{await refreshDB();dashboardDataUpdated();render();toast("Dashboard actualizado")}
  catch(err){dashboardSyncError=true;renderDashboardSync();toast("No se pudo actualizar el dashboard. Inténtalo de nuevo.");console.error(err)}
  finally{btn.disabled=false;btn.textContent="↻ Actualizar"}
};
$("#dashboardExport").onclick=()=>{
  const m=dashboardModel;
  if(!staffCan('dashboard')||!m)return toast("Aún no hay datos para exportar");
  downloadCSV(`resumen-${m.from}-${m.to}.csv`,[["Fecha (Perú)","Pedidos","Unidades","Ventas (PEN)","Envíos cobrados (PEN)","Compras (PEN)"],...m.series.map(d=>[d.day,d.count,d.units,d.total.toFixed(2),d.shipping.toFixed(2),d.purchases.toFixed(2)])]);
};
