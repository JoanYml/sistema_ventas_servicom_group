// ============================================================
//  Dashboard: rango de fechas, agrupación, pronóstico y reposición
//  Trabaja con lo que devuelve get_dashboard_report (supabase/08_dashboard.sql).
//  Son funciones puras: no tocan la página, así se pueden probar solas.
// ============================================================

const DASH_RANGE_KEY="servicom_dashboard_range";
const DASH_PRESETS=[
  {id:"today",label:"Hoy"},
  {id:"7",label:"Últimos 7 días"},
  {id:"30",label:"Últimos 30 días"},
  {id:"month",label:"Este mes"},
  {id:"lastMonth",label:"Mes anterior"},
  {id:"90",label:"Últimos 90 días"},
  {id:"year",label:"Este año"},
  {id:"custom",label:"Personalizado"}
];
const DASH_WEEKDAYS=["Lunes","Martes","Miércoles","Jueves","Viernes","Sábado","Domingo"];

// ---------- Fechas (texto AAAA-MM-DD, hora de Perú) ----------
function dashDaysBetween(from,to){return Math.round((Date.parse(to+"T12:00:00Z")-Date.parse(from+"T12:00:00Z"))/864e5)}
function dashMonthStart(day){return day.slice(0,8)+"01"}
function dashMonthEnd(day){const d=new Date(Date.UTC(+day.slice(0,4),+day.slice(5,7),0));return d.toISOString().slice(0,10)}
function dashWeekday(day){return(new Date(day+"T12:00:00Z").getUTCDay()+6)%7} // 0 = lunes
function dashValidDay(v){return /^\d{4}-\d{2}-\d{2}$/.test(v||"")&&Number.isFinite(Date.parse(v+"T12:00:00Z"))}

function dashboardPresetRange(id,today){
  switch(id){
    case"today":return{from:today,to:today};
    case"7":return{from:shiftDashboardDay(today,-6),to:today};
    case"90":return{from:shiftDashboardDay(today,-89),to:today};
    case"month":return{from:dashMonthStart(today),to:today};
    case"lastMonth":{const end=shiftDashboardDay(dashMonthStart(today),-1);return{from:dashMonthStart(end),to:end}}
    case"year":return{from:today.slice(0,4)+"-01-01",to:today};
    default:return{from:shiftDashboardDay(today,-29),to:today};
  }
}
// Rango válido: desde ≤ hasta, hasta ≤ hoy y como máximo diez años
function normalizeDashboardRange(range,today){
  let from=dashValidDay(range?.from)?range.from:null,to=dashValidDay(range?.to)?range.to:null;
  if(!from||!to)return{preset:"30",...dashboardPresetRange("30",today)};
  if(from>to)[from,to]=[to,from];
  if(to>today)to=today;
  if(from>to)from=to;
  if(dashDaysBetween(from,to)>3660)from=shiftDashboardDay(to,-3660);
  return{preset:range.preset||"custom",from,to};
}
function loadDashboardRange(today){
  try{
    const saved=JSON.parse(localStorage.getItem(DASH_RANGE_KEY)||"null");
    if(saved&&saved.preset&&saved.preset!=="custom")return{preset:saved.preset,...dashboardPresetRange(saved.preset,today)};
    if(saved)return normalizeDashboardRange(saved,today);
  }catch{}
  return{preset:"30",...dashboardPresetRange("30",today)};
}
function saveDashboardRange(range){try{localStorage.setItem(DASH_RANGE_KEY,JSON.stringify(range))}catch{}}

// ---------- Agrupación de la serie ----------
function dashboardBucketUnit(days){return days<=62?"day":days<=400?"week":"month"}
function groupDashboardSeries(series,unit){
  const groups=[];
  for(const d of series){
    const key=unit==="day"?d.day:unit==="month"?d.day.slice(0,7):shiftDashboardDay(d.day,-dashWeekday(d.day));
    let g=groups[groups.length-1];
    if(!g||g.key!==key){g={key,from:d.day,to:d.day,total:0,count:0,units:0,purchases:0};groups.push(g)}
    g.to=d.day;g.total+=dashboardNumber(d.total);g.count+=dashboardNumber(d.count);g.units+=dashboardNumber(d.units);g.purchases+=dashboardNumber(d.purchases);
  }
  return groups;
}

// Promedio de ventas por día de la semana dentro del rango
function dashboardWeekdays(series){
  const rows=DASH_WEEKDAYS.map(name=>({name,total:0,count:0,days:0}));
  for(const d of series){const r=rows[dashWeekday(d.day)];r.total+=dashboardNumber(d.total);r.count+=dashboardNumber(d.count);r.days++}
  return rows.map(r=>({...r,avg:r.days?r.total/r.days:0}));
}

function dashboardCategories(products){
  const map=new Map();
  for(const p of products){const c=map.get(p.category)||{name:p.category,revenue:0,qty:0};c.revenue+=dashboardNumber(p.revenue);c.qty+=dashboardNumber(p.qty);map.set(p.category,c)}
  const total=[...map.values()].reduce((s,c)=>s+c.revenue,0);
  return[...map.values()].map(c=>({...c,share:total?c.revenue/total*100:0})).sort((a,b)=>b.revenue-a.revenue);
}

// ---------- Pronóstico de ventas ----------
// Usa las ventas semanales recientes: un promedio que pesa más las últimas
// semanas, más la tendencia de hasta 12 semanas (amortiguada). El margen
// sale del error que habría tenido el mismo método en semanas pasadas.
const DASH_HORIZONS=[7,15,30,60,90];

// Semanas completas que terminan hoy, a partir de ventas diarias (la más reciente al final)
function weeksFromDaily(days){
  const weeks=[];
  for(let end=days.length;end-7>=0;end-=7){
    const chunk=days.slice(end-7,end);
    weeks.unshift({from:chunk[0].day,to:chunk[6].day,total:chunk.reduce((s,d)=>s+dashboardNumber(d.total),0),count:chunk.reduce((s,d)=>s+dashboardNumber(d.count),0)});
  }
  return weeks;
}
// 52 semanas a partir de las ventas semanales por producto (w = 0 la más antigua, 51 la que termina hoy)
function weeksFromProducts(rows,ids,metric,today){
  const vals=Array(52).fill(0);
  for(const r of rows||[]){
    if(ids&&!ids.has(String(r.id)))continue;
    const w=Number(r.w);
    if(w>=0&&w<52)vals[w]+=dashboardNumber(metric==="units"?r.units:r.revenue);
  }
  return vals.map((total,i)=>{const to=shiftDashboardDay(today,-(51-i)*7);return{from:shiftDashboardDay(to,-6),to,total,count:0}});
}

function forecastFromWeeks(allWeeks,{today,horizon=30,monthToDate=null,ticket=0,idleDays=null,last=null}={}){
  const empty={ok:false,horizon,reason:"Todavía no hay ventas suficientes para estimar. Se necesitan al menos 3 semanas con ventas."};
  const first=allWeeks.findIndex(w=>w.total>0);
  if(first<0)return empty;
  const weeks=allWeeks.slice(first);
  if(weeks.length<3||weeks.filter(w=>w.total>0).length<3)return empty;
  const W=weeks.slice(-16),vals=W.map(w=>w.total);
  const predictFrom=list=>{
    const lastFour=list.slice(-4),weights=lastFour.map((_,i)=>i+1);
    const level=lastFour.reduce((s,v,i)=>s+v*weights[i],0)/weights.reduce((x,y)=>x+y,0);
    const t=list.slice(-12),n=t.length;
    let slope=0;
    if(n>=3){const mx=(n-1)/2,my=t.reduce((x,y)=>x+y,0)/n;let num=0,den=0;t.forEach((v,i)=>{num+=(i-mx)*(v-my);den+=(i-mx)**2});slope=den?num/den:0}
    slope*=0.5;
    const cap=0.15*Math.max(level,1e-9);
    return{level,slope:Math.max(-cap,Math.min(cap,slope))};
  };
  const errors=[];
  for(let i=Math.max(4,vals.length-10);i<vals.length;i++){
    const{level,slope}=predictFrom(vals.slice(0,i));
    errors.push(vals[i]-Math.max(0,level+slope));
  }
  const sd=errors.length?Math.sqrt(errors.reduce((s,e)=>s+e*e,0)/errors.length):0;
  const{level,slope}=predictFrom(vals);
  const weekAt=k=>Math.max(0,level+slope*k);
  const sumDays=n=>{let t=0;for(let k=1;k*7<=n;k++)t+=weekAt(k);const rest=n%7;if(rest)t+=weekAt(Math.ceil(n/7))*rest/7;return t};
  const total=sumDays(horizon),spread=1.28*sd*Math.sqrt(horizon/7);
  // Comparación con los mismos días hacia atrás
  const pastWeeks=Math.ceil(horizon/7);
  const lastSame=last??W.slice(-pastWeeks).reduce((s,w)=>s+w.total,0)*horizon/(pastWeeks*7);
  // Cierre del mes en curso
  const monthStart=dashMonthStart(today),monthEnd=dashMonthEnd(today);
  const actual=monthToDate??0,restDays=dashDaysBetween(today,monthEnd);
  const rest=sumDays(30)/30*restDays,restSpread=1.28*sd*Math.sqrt(restDays/7);
  const mean=vals.reduce((x,y)=>x+y,0)/vals.length;
  const cv=mean?Math.sqrt(vals.reduce((s,v)=>s+(v-mean)**2,0)/vals.length)/mean:1;
  const confidence=weeks.length>=12&&cv<0.35?"alta":weeks.length>=6&&cv<0.6?"media":"baja";
  let idleWeeks=0;for(let i=W.length-1;i>=0&&W[i].total===0;i--)idleWeeks++;
  const weekStart=shiftDashboardDay(today,1);
  return{
    ok:true,horizon,weeksUsed:W.length,confidence,idleDays:idleDays??idleWeeks*7,
    next:{total,low:Math.max(0,total-spread),high:total+spread,orders:ticket?Math.round(total/ticket):0},
    last:lastSame,trendPct:lastSame?(total-lastSame)/lastSame*100:null,
    month:{label:new Date(monthStart+"T12:00:00Z").toLocaleDateString("es-PE",{month:"long",year:"numeric",timeZone:"UTC"}),actual,rest,restDays,
      total:actual+rest,low:actual+Math.max(0,rest-restSpread),high:actual+rest+restSpread},
    weeks:W.slice(-12).map(w=>({from:w.from,to:w.to,total:w.total})),
    ahead:Array.from({length:Math.min(13,pastWeeks)},(_,i)=>{const v=weekAt(i+1);return{from:shiftDashboardDay(weekStart,i*7),to:shiftDashboardDay(weekStart,i*7+6),total:v,low:Math.max(0,v-1.28*sd),high:v+1.28*sd}})
  };
}

// Pronóstico general a partir de las ventas diarias (pedidos completos)
function forecastSales(history,today,horizon=30){
  const days=(history||[]).filter(d=>d.day<=today);
  const first=days.findIndex(d=>dashboardNumber(d.total)>0);
  if(first<0)return forecastFromWeeks([],{today,horizon});
  const active=days.slice(first),weeks=weeksFromDaily(active);
  const recent=weeks.slice(-12),recentTotal=recent.reduce((s,w)=>s+w.total,0),recentCount=recent.reduce((s,w)=>s+w.count,0);
  let idle=0;for(let i=days.length-1;i>=0&&dashboardNumber(days[i].total)===0;i--)idle++;
  const f=forecastFromWeeks(weeks,{today,horizon,
    monthToDate:days.filter(d=>d.day>=dashMonthStart(today)).reduce((s,d)=>s+dashboardNumber(d.total),0),
    ticket:recentCount?recentTotal/recentCount:0,idleDays:idle,
    last:days.slice(-horizon).reduce((s,d)=>s+dashboardNumber(d.total),0)});
  // Compatibilidad: next30/last30 para la reposición
  if(f.ok){f.next30=f.next;f.last30=f.last}
  return f;
}

// Productos que se pueden elegir en el filtro del pronóstico
function forecastCatalog(model){
  const map=new Map();
  for(const v of model.velocity)map.set(String(v.id),{id:String(v.id),name:v.name,category:v.category});
  for(const r of model.productWeeks)if(!map.has(String(r.id)))map.set(String(r.id),{id:String(r.id),name:r.name||"Producto sin nombre",category:"Sin categoría"});
  return[...map.values()].sort((a,b)=>a.name.localeCompare(b.name,"es"));
}
// Pronóstico según el filtro elegido: {horizon, category, product, metric}
function forecastForFilter(model,filter){
  const catalog=forecastCatalog(model);
  let ids=null;
  if(filter.product&&filter.product!=="all")ids=new Set([String(filter.product)]);
  else if(filter.category&&filter.category!=="all")ids=new Set(catalog.filter(p=>p.category===filter.category).map(p=>p.id));
  const build=metric=>{
    const monthToDate=(model.productMonth||[]).filter(r=>!ids||ids.has(String(r.id))).reduce((s,r)=>s+dashboardNumber(metric==="units"?r.units:r.revenue),0);
    let ticket=0;
    if(metric==="revenue"&&!ids){const g=model.forecast;ticket=g.ok&&g.next.orders?g.next.total/g.next.orders:0}
    return forecastFromWeeks(weeksFromProducts(model.productWeeks,ids,metric,model.today),{today:model.today,horizon:filter.horizon,monthToDate,ticket,
      idleDays:!ids&&model.forecast.ok?model.forecast.idleDays:null});
  };
  const metric=filter.metric==="units"?"units":"revenue";
  return{main:build(metric),other:build(metric==="units"?"revenue":"units"),metric,ids,catalog};
}

// ---------- Reposición sugerida ----------
// Ventas por día de cada producto (pesa más el último mes) proyectadas a 30
// días con la tendencia del pronóstico, más 7 días de reserva.
function restockSuggestions(velocity,forecast){
  let growth=1;
  if(forecast?.ok&&forecast.last30>0)growth=Math.max(0.5,Math.min(1.5,forecast.next30.total/forecast.last30));
  return(velocity||[]).filter(p=>p.active!==false).map(p=>{
    const daily=0.6*dashboardNumber(p.units30)/30+0.4*dashboardNumber(p.units90)/90;
    const stock=dashboardNumber(p.stock),demand=daily*30*growth;
    const cover=daily>0?stock/daily:Infinity;
    const suggested=daily>0?Math.max(0,Math.ceil(demand+daily*7-stock)):0;
    const level=stock===0&&daily>0?"out":cover<7?"urgent":cover<30?"soon":"ok";
    return{...p,daily,demand,cover,suggested,level};
  }).filter(p=>p.daily>0).sort((a,b)=>a.cover-b.cover||b.daily-a.daily);
}

// ---------- Modelo completo del dashboard ----------
function dashboardChangeValue(cur,prev){if(!prev)return cur?null:0;return(cur-prev)/prev*100}
function buildDashboardModel(r){
  const purchasesByDay=new Map((r.purchases||[]).map(p=>[String(p.day).slice(0,10),dashboardNumber(p.total)]));
  const series=(r.series||[]).map(d=>({day:String(d.day).slice(0,10),count:dashboardNumber(d.count),total:dashboardNumber(d.total),units:dashboardNumber(d.units),shipping:dashboardNumber(d.shipping),purchases:purchasesByDay.get(String(d.day).slice(0,10))||0}));
  const previous=(r.previous||[]).map(d=>({day:String(d.day).slice(0,10),count:dashboardNumber(d.count),total:dashboardNumber(d.total),units:dashboardNumber(d.units)}));
  const sum=(list,k)=>list.reduce((s,d)=>s+d[k],0);
  const revenue=sum(series,"total"),orders=sum(series,"count"),units=sum(series,"units"),purchases=sum(series,"purchases");
  const pRevenue=sum(previous,"total"),pOrders=sum(previous,"count"),pUnits=sum(previous,"units"),pPurchases=dashboardNumber(r.previousPurchases);
  const ticket=orders?revenue/orders:0,pTicket=pOrders?pRevenue/pOrders:0;
  const today=String(r.today).slice(0,10);
  const products=(r.products||[]).map(p=>({...p,qty:dashboardNumber(p.qty),revenue:dashboardNumber(p.revenue),orders:dashboardNumber(p.orders)}));
  const history=(r.history||[]).map(d=>({day:String(d.day).slice(0,10),count:dashboardNumber(d.count),total:dashboardNumber(d.total)}));
  const forecast=forecastSales(history,today);
  const velocity=(r.velocity||[]).map(v=>({...v,stock:dashboardNumber(v.stock)}));
  const sold=new Set(products.map(p=>String(p.id)));
  const unit=dashboardBucketUnit(series.length);
  return{
    from:String(r.from).slice(0,10),to:String(r.to).slice(0,10),days:dashboardNumber(r.days),today,
    prevFrom:String(r.prevFrom).slice(0,10),prevTo:String(r.prevTo).slice(0,10),
    owner:!!r.owner,financeInstalled:r.financeInstalled!==false,
    series,previous,unit,groups:groupDashboardSeries(series,unit),previousGroups:groupDashboardSeries(previous,unit),
    kpi:{
      revenue,orders,units,ticket,purchases,balance:revenue-purchases,shipping:sum(series,"shipping"),
      revenueChange:dashboardChangeValue(revenue,pRevenue),ordersChange:dashboardChangeValue(orders,pOrders),
      unitsChange:dashboardChangeValue(units,pUnits),ticketChange:dashboardChangeValue(ticket,pTicket),
      purchasesChange:dashboardChangeValue(purchases,pPurchases),balanceChange:dashboardChangeValue(revenue-purchases,pRevenue-pPurchases),
      previousRevenue:pRevenue
    },
    statuses:(r.statuses||[]).map(s=>({name:s.name,count:dashboardNumber(s.count)})),
    products,categories:dashboardCategories(products),weekdays:dashboardWeekdays(series),
    unsold:velocity.filter(v=>v.active!==false&&!sold.has(String(v.id))),
    purchasesByAccount:(r.purchasesByAccount||[]).map(a=>({account:a.account,total:dashboardNumber(a.total)})),
    forecast,restock:restockSuggestions(velocity,forecast),velocity,
    productWeeks:(r.productWeeks||[]).map(x=>({...x,id:String(x.id),w:Number(x.w),revenue:dashboardNumber(x.revenue),units:dashboardNumber(x.units)})),
    productMonth:(r.productMonth||[]).map(x=>({...x,id:String(x.id),revenue:dashboardNumber(x.revenue),units:dashboardNumber(x.units)})),
    recent:r.recent||[],inventory:r.inventory||{},lowStock:r.lowStock||[],stockCategories:r.categories||[],pending:dashboardNumber(r.pending)
  };
}
