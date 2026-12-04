// Tablas en celular: copia el título de cada columna a sus celdas (data-label)
// para que admin/css/movil.css pueda mostrar cada fila como una tarjeta.
// Funciona con las tablas que ya existen y con las que se dibujan después.
(function(){
  const EXCLUDE='.chart-data table,.finance-trial-table,[data-mobile-table="off"]';

  function labelTable(table){
    if(table.matches(EXCLUDE))return;
    const rows=table.tHead?.rows;
    // Solo tablas con una fila de encabezado simple
    if(!rows||rows.length!==1||[...rows[0].cells].some(th=>th.colSpan>1))return;
    const labels=[...rows[0].cells].map(th=>th.textContent.trim());
    table.classList.add('mobile-cards');
    for(const body of table.tBodies){
      for(const tr of body.rows){
        [...tr.cells].forEach((td,i)=>{
          if(td.colSpan>1){td.classList.add('mobile-cards-full');return}
          const label=labels[i]||'';
          if(td.dataset.label!==label)td.dataset.label=label;
        });
      }
    }
  }

  function labelAll(){document.querySelectorAll('table').forEach(labelTable)}

  let pending=false;
  function schedule(){
    if(pending)return;
    pending=true;
    requestAnimationFrame(()=>{pending=false;labelAll()});
  }

  function start(){
    labelAll();
    new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);
  else start();
})();
