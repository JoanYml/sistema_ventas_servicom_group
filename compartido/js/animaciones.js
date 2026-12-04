// Animaciones de la página:
// - Las secciones aparecen suavemente al bajar (clase .revela / .visible en marca.css).
// - El contador del carrito y de favoritos "salta" cuando cambia.
// No hace nada si el dispositivo pide reducir el movimiento.
(function(){
  const reduce=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(reduce)return;

  const REVEAL=[
    '.store-benefits','.store-category-section .section-head','.store-categories',
    '.store-how .section-head','.store-steps>article','.store-help-copy','.store-faq',
    '.store-footer>*'
  ].join(',');

  function startReveal(){
    if(!('IntersectionObserver' in window))return;
    const items=[...document.querySelectorAll(REVEAL)];
    if(!items.length)return;
    const io=new IntersectionObserver(entries=>{
      for(const entry of entries){
        if(!entry.isIntersecting)continue;
        entry.target.classList.add('visible');
        io.unobserve(entry.target);
      }
    },{rootMargin:'0px 0px -8% 0px',threshold:.08});
    items.forEach(el=>{
      // Los elementos hermanos aparecen uno tras otro
      const siblings=[...el.parentElement.children].filter(c=>c.matches(REVEAL));
      const index=Math.max(0,siblings.indexOf(el));
      el.style.transitionDelay=Math.min(index,5)*70+'ms';
      el.classList.add('revela');
      io.observe(el);
    });
  }

  function bumpOnChange(id){
    const el=document.getElementById(id);
    if(!el)return;
    let last=el.textContent;
    new MutationObserver(()=>{
      const now=el.textContent;
      if(now===last)return;
      const grew=Number(now)>Number(last);
      last=now;
      if(!grew)return;
      el.classList.remove('salta');void el.offsetWidth;el.classList.add('salta');
    }).observe(el,{childList:true,characterData:true,subtree:true});
  }

  function start(){
    startReveal();
    bumpOnChange('cartCount');
    bumpOnChange('favCount');
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);
  else start();
})();
