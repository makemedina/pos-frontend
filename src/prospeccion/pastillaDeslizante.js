// Efecto "tap pill glide": un indicador absoluto que se DESLIZA de la opcion
// activa anterior a la nueva en grupos de seleccion unica.
//
// Se inyecta como <script> (igual que prospeccionScript.js, via ?raw) y expone
// window.__deslizarPastilla(contenedor, opciones). Opciones:
//   selector: boton activo dentro del contenedor (por defecto ".on")
//   barra:    si es un numero, el indicador es una barra de ese alto (px) pegada
//             arriba (barra inferior de pestanas) en vez de una pastilla.
(function(){
  "use strict";
  if (window.__deslizarPastilla) return;

  // Ultima posicion por contenedor: si el innerHTML borra el indicador, el nuevo
  // arranca desde donde estaba el anterior y la transicion se ve.
  const ultima = new WeakMap();
  const vivos = new Set();

  function aplica(cont, ind, r){
    ind.style.width = r.w + "px";
    ind.style.height = r.h + "px";
    ind.style.transform = "translate(" + r.x + "px," + r.y + "px)";
    if (r.radio != null) ind.style.borderRadius = r.radio;
  }

  function mide(cont, ind, selector, barra){
    const btn = cont.querySelector(selector);
    if (!btn || !btn.offsetWidth) return null;
    const r = barra
      ? { x: btn.offsetLeft, y: 0, w: btn.offsetWidth, h: barra, radio: "0" }
      : { x: btn.offsetLeft, y: btn.offsetTop, w: btn.offsetWidth, h: btn.offsetHeight,
          radio: getComputedStyle(btn).borderRadius };
    return r;
  }

  function deslizarPastilla(cont, opc){
    if (!cont) return;
    opc = opc || {};
    const selector = opc.selector || ".on";
    const barra = opc.barra || 0;
    cont.__pastilla = { selector, barra };
    vivos.add(cont);

    let ind = cont.querySelector(":scope > .pastilla-indicador");
    const nuevo = !ind;
    if (nuevo){
      ind = document.createElement("span");
      ind.className = "pastilla-indicador";
      ind.setAttribute("aria-hidden", "true");
      cont.insertBefore(ind, cont.firstChild);
    }
    if (barra) ind.classList.add("barra");

    const dest = mide(cont, ind, selector, barra);
    if (!dest){ ind.style.opacity = "0"; return; }
    ind.style.opacity = "1";

    const previa = ultima.get(cont);
    if (!previa || !ind.dataset.listo){
      // Primer posicionamiento: sin transicion. Si el indicador se recreo y
      // hay posicion previa, arrancamos desde ella y luego deslizamos.
      ind.classList.add("sin-trans");
      aplica(cont, ind, previa || dest);
      void ind.offsetWidth; // fuerza reflow
      ind.dataset.listo = "1";
      if (previa){
        ind.classList.remove("sin-trans");
        void ind.offsetWidth;
        aplica(cont, ind, dest);
      } else {
        requestAnimationFrame(function(){ ind.classList.remove("sin-trans"); });
      }
    } else {
      ind.classList.remove("sin-trans");
      aplica(cont, ind, dest);
    }
    ultima.set(cont, dest);
  }

  // Al cambiar el tamano se recalcula sin animar.
  window.addEventListener("resize", function(){
    vivos.forEach(function(cont){
      if (!cont.isConnected){ vivos.delete(cont); return; }
      const cfg = cont.__pastilla;
      const ind = cont.querySelector(":scope > .pastilla-indicador");
      if (!cfg || !ind) return;
      const dest = mide(cont, ind, cfg.selector, cfg.barra);
      if (!dest) return;
      ind.classList.add("sin-trans");
      aplica(cont, ind, dest);
      ultima.set(cont, dest);
      void ind.offsetWidth;
      requestAnimationFrame(function(){ ind.classList.remove("sin-trans"); });
    });
  });

  window.__deslizarPastilla = deslizarPastilla;
})();
