const DASHBOARD_TIMEZONE="America/Lima";
const DASHBOARD_STATUSES=["Confirmado","Despachando","Enviando","Entregado"];

function dashboardDay(value){
  const date=new Date(value);
  if(!Number.isFinite(date.getTime()))return null;
  const parts=new Intl.DateTimeFormat("en-US",{timeZone:DASHBOARD_TIMEZONE,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(date);
  const part=type=>parts.find(p=>p.type===type).value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}
function shiftDashboardDay(day,amount){
  const date=new Date(day+"T12:00:00Z");
  date.setUTCDate(date.getUTCDate()+amount);
  return date.toISOString().slice(0,10);
}
function dashboardNumber(value){const n=Number(value);return Number.isFinite(n)?Math.max(0,n):0}
function dashboardChange(current,previous){
  if(!previous)return current?null:0;
  return (current-previous)/previous*100;
}
