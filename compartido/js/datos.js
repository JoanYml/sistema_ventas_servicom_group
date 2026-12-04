const SUPABASE_BUCKET="product-images";
const MY_ORDERS_KEY="servicom_my_orders";
const sb=(window.supabase&&typeof SUPABASE_URL==="string"&&!SUPABASE_URL.includes("TU-PROYECTO"))
  ?window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY)
  :null;

let DB={products:[],orders:[],delivery:null};
const DEFAULT_FREE_SHIPPING=150;
let dbScope="tienda";
let adminDataRole=null;
// Rango del dashboard {preset,from,to}; lo define admin/panel/panel.js
let adminDashboardRange=null;
function configureAdminData(role){adminDataRole=role;DB={products:[],orders:[],delivery:null}}

function getDB(){return DB}
function requireClient(){
  if(!sb)throw new Error("Falta configurar Supabase en compartido/js/supabase-config.js");
  return sb;
}

function rowToProduct(r){
  return{
    id:r.id,name:r.name,category:r.category,price:Number(r.price),stock:r.stock,active:r.active,
    icon:r.icon||"📦",description:r.description||"",
    iconImageRef:r.icon_image||null,imageRef:r.image||null,detailImageRefs:r.detail_images||[]
  };
}
function productToRow(p){
  const row={
    name:p.name,category:p.category,price:p.price,stock:p.stock,active:p.active!==false,
    icon:p.icon||"📦",description:p.description||"",
    icon_image:p.iconImageRef||null,image:p.imageRef||null,detail_images:p.detailImageRefs||[]
  };
  if(p.id!==undefined)row.id=p.id;
  return row;
}
function rowToOrder(r){
  return{id:r.id,date:r.created_at,customer:r.customer,items:r.items,total:Number(r.total),status:r.status};
}

function getMyOrders(){
  try{const v=JSON.parse(localStorage.getItem(MY_ORDERS_KEY)||"[]");return Array.isArray(v)?v:[]}
  catch{return[]}
}
function rememberOrder(order){
  const list=getMyOrders().filter(x=>x.id!==order.id);
  list.unshift({id:order.id,token:order.token});
  localStorage.setItem(MY_ORDERS_KEY,JSON.stringify(list.slice(0,100)));
}

// Envíos y recojo: tarifas por distrito, sucursales y monto de envío gratis (supabase/envios_checkout.sql)
function rowToDeliveryOption(r){
  return{id:r.id,kind:r.kind,name:r.name,price:Number(r.price),detail:r.detail||"",active:r.active!==false,sort:r.sort||0};
}
async function fetchDeliveryConfig(c){
  try{
    const [opts,settings]=await Promise.all([
      c.from("delivery_options").select("id,kind,name,price,detail,active,sort").order("kind").order("sort").order("id"),
      c.from("store_settings").select("free_shipping_threshold").limit(1)
    ]);
    if(opts.error)throw opts.error;
    if(settings.error)throw settings.error;
    return{
      options:opts.data.map(rowToDeliveryOption),
      threshold:settings.data[0]?Number(settings.data[0].free_shipping_threshold):DEFAULT_FREE_SHIPPING
    };
  }catch(err){
    // Si aún no se ejecutó envios_checkout.sql, la tienda sigue funcionando sin estas opciones
    console.warn("No se pudieron cargar las opciones de entrega",err);
    return null;
  }
}
function freeShippingThreshold(){return DB.delivery?.threshold??DEFAULT_FREE_SHIPPING}
function deliveryOptions(kind){return(DB.delivery?.options||[]).filter(o=>o.active&&(!kind||o.kind===kind))}
// Costo de envío según el subtotal (el servidor vuelve a calcularlo al crear el pedido)
function shippingCost(option,subtotal){
  if(!option||option.kind!=="envio")return 0;
  return subtotal>=freeShippingThreshold()?0:option.price;
}

function initDB(scope){dbScope=scope==="admin"?"admin":"tienda"}

async function readAllAdminRows(client,table,column,ascending=true,columns="*"){
  const rows=[],pageSize=500;
  for(let offset=0;;offset+=pageSize){
    let query=client.from(table).select(columns).order(column,{ascending});
    if(column!=="id")query=query.order("id",{ascending});
    const result=await query.range(offset,offset+pageSize-1);
    if(result.error)throw result.error;
    rows.push(...result.data);
    if(result.data.length<pageSize)return rows;
  }
}

async function refreshDB(){
  const c=requireClient();
  if(dbScope==="admin"&&adminDataRole==='accountant'){
    const next={products:[],orders:[],delivery:null,dashboard:await fetchDashboardReport(c)},changed=JSON.stringify(next)!==JSON.stringify(DB);DB=next;return changed;
  }
  if(dbScope==="admin"&&!['admin','employee'].includes(adminDataRole))throw new Error('La cuenta no tiene acceso al panel.');
  const prod=dbScope==="admin"
    ?{data:adminDataRole==='admin'?await readAllAdminRows(c,"products","id"):[]}
    :await c.from("products").select("*").order("id");
  if(prod.error)throw prod.error;
  const products=prod.data.map(rowToProduct);
  let orders=[];
  if(dbScope==="admin"){
    orders=(await readAllAdminRows(c,"orders","created_at",false,"id,created_at,customer,items,total,status")).map(rowToOrder);
  }else{
    const tokens=getMyOrders().map(x=>x.token);
    if(tokens.length){
      const r=await c.rpc("get_my_orders",{p_tokens:tokens});
      if(r.error)throw r.error;
      orders=r.data||[];
    }
  }
  const delivery=(dbScope==="tienda"||adminDataRole==="admin")?await fetchDeliveryConfig(c):null;
  const next={products,orders,delivery};
  if(dbScope==="admin"&&adminDataRole==="admin")next.dashboard=await fetchDashboardReport(c);
  const changed=JSON.stringify(next)!==JSON.stringify(DB);
  DB=next;
  return changed;
}

function oneRow(res,fallbackMsg){
  if(res.error)throw res.error;
  if(!res.data||!res.data.length)throw new Error(fallbackMsg);
  return res.data[0];
}

async function apiInsertProduct(p){
  const res=await requireClient().from("products").insert(productToRow(p)).select();
  return rowToProduct(oneRow(res,"No tienes permiso para crear productos (inicia sesión como administrador)"));
}
async function apiPatchProduct(id,patch){
  const res=await requireClient().from("products").update(patch).eq("id",id).select();
  return rowToProduct(oneRow(res,"No se pudo actualizar: la sesión venció o no tienes permiso"));
}
async function apiDeleteProduct(id){
  const res=await requireClient().from("products").delete().eq("id",id).select();
  oneRow(res,"No se pudo eliminar: la sesión venció o no tienes permiso");
}
async function apiUpdateOrderStatus(id,status,expectedStatus){
  let query=requireClient().from("orders").update({status}).eq("id",id);
  if(expectedStatus!==undefined)query=query.eq("status",expectedStatus);
  const res=await query.select("id,created_at,customer,items,total,status");
  return rowToOrder(oneRow(res,"El pedido cambió o no tienes permiso. Actualiza el listado y vuelve a intentarlo."));
}
async function apiCreateOrder(customer,items){
  const res=await requireClient().rpc("create_order",{p_customer:customer,p_items:items});
  if(res.error)throw res.error;
  rememberOrder(res.data);
  await refreshDB();
  return res.data;
}

// Buscar un pedido por número y DNI (desde cualquier dispositivo)
async function apiFindOrder(id,dni){
  const res=await requireClient().rpc("find_order",{p_id:id,p_dni:dni});
  if(res.error)throw res.error;
  if(!res.data)return null;
  rememberOrder(res.data);
  await refreshDB();
  return res.data;
}

// Panel: editar opciones de entrega y el monto de envío gratis
async function apiSaveDeliveryOption(option){
  const row={kind:option.kind,name:option.name.trim(),price:Number(option.price)||0,detail:(option.detail||"").trim(),active:option.active!==false,sort:Number(option.sort)||0};
  const c=requireClient();
  const res=option.id?await c.from("delivery_options").update(row).eq("id",option.id).select():await c.from("delivery_options").insert(row).select();
  return rowToDeliveryOption(oneRow(res,"No se pudo guardar: la sesión venció o no tienes permiso"));
}
async function apiDeleteDeliveryOption(id){
  const res=await requireClient().from("delivery_options").delete().eq("id",id).select();
  oneRow(res,"No se pudo eliminar: la sesión venció o no tienes permiso");
}
async function apiSaveFreeShipping(amount){
  const res=await requireClient().from("store_settings").update({free_shipping_threshold:Number(amount),updated_at:new Date().toISOString()}).eq("id",true).select();
  return Number(oneRow(res,"No se pudo guardar: la sesión venció o no tienes permiso").free_shipping_threshold);
}

// Dashboard: reporte del rango elegido (supabase/dashboard.sql).
// Si falla, se guarda el error para mostrar un aviso sin romper el panel.
async function fetchDashboardReport(c){
  if(!adminDashboardRange)return null;
  const {data,error}=await c.rpc("get_dashboard_report",{p_from:adminDashboardRange.from,p_to:adminDashboardRange.to});
  if(error){console.warn("No se pudo cargar el dashboard",error);return{error:{code:error.code,message:error.message}}}
  return data;
}
async function reloadDashboardReport(){
  const report=await fetchDashboardReport(requireClient());
  if(report?.error&&!["PGRST202","42883"].includes(report.error.code))throw new Error(report.error.message);
  DB={...DB,dashboard:report};
}
