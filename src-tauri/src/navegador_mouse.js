// Vai em toda página que o bot abre: guarda onde o mouse dele está, para o IGNIS desenhar um grande por cima.
(() => {
  const MARCA = "__ignisMouse";
  const anotar = (x, y, clique) => {
    // Dentro de um quadro (iframe), quem sabe a posição dele na página é o de fora.
    if (window !== window.top) return window.parent.postMessage({ [MARCA]: [x, y, clique] }, "*");
    const m = (window[MARCA] ??= { x: 0, y: 0, cliques: 0 });
    m.x = x;
    m.y = y;
    m.cliques += clique;
  };
  addEventListener("mousemove", (e) => anotar(e.clientX, e.clientY, 0), true);
  addEventListener("mousedown", (e) => anotar(e.clientX, e.clientY, 1), true);
  addEventListener("message", (e) => {
    const veio = e.data?.[MARCA];
    if (!Array.isArray(veio)) return;
    const quadro = [...document.querySelectorAll("iframe, frame")].find((f) => f.contentWindow === e.source);
    if (!quadro) return;
    const r = quadro.getBoundingClientRect();
    anotar(veio[0] + r.left + quadro.clientLeft, veio[1] + r.top + quadro.clientTop, veio[2]);
  });
})();
