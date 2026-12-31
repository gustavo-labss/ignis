// Motor das peças 3D do losango. Quem chama é o `<ignis-losango>`, por `import()`: o three.js
// não entra no pacote de abertura do app, só é buscado quando o primeiro losango aparece.
//
// As peças são as da rodada 3 do Designer (ignis-design/losango-3d/rodada-3/_build/main.js):
// 5 Lâminas, 6A arestas com o cristal dentro, 6B só as arestas e 6C só o cristal. A geometria,
// a luz, a sombra e o ritmo vieram de lá; saíram a placa cinza que girava no fundo da 6A/6B e
// qualquer rosto ou símbolo.
//
// Quem escolhe a peça é o usuário, e ela vale para o app inteiro. O ESTADO escolhe o MOVIMENTO,
// e quem diz qual movimento cada peça faz em cada estado é a lista das peças
// (`pecasDoLosango.ts`): aqui ficam só os gestos. Peça sem movimento declarado flutua.
//
// `gesto()` é a flutuação, igual para as quatro peças: sobe e desce devagar e acerta a sombra.
// Por dentro, cada peça anda pelo próprio relógio `u` — que corre quando o movimento é "gira" e
// para na pose de repouso dela quando é só flutuar. Nenhum giro passa pelo eixo Y: de perfil as
// Lâminas viram um risco.
//
// Economias (seção 3 do contrato):
//   · um único contexto WebGL para o app inteiro, num canvas de 512 que nunca entra na página;
//   · desenha num canto desse canvas e copia para o canvas 2D de quem pediu — quem reparte o
//     mesmo estado, tamanho e fundo recebe cópia do mesmo quadro (o palco é quem agrupa);
//   · cada cena nasce na primeira vez que alguém pede a peça, e `libera()` devolve tudo;
//   · o fundo fica transparente: a peça não leva nenhum quadrado atrás dela.

import * as THREE from "three";
import { ConvexGeometry } from "three/examples/jsm/geometries/ConvexGeometry.js";
import { PASSAGEM, movimentoDaPeca, type Movimento, type PecaDoLosango } from "./pecasDoLosango";
import type { EstadoDoLosango } from "../rosto";

/* ---------- medidas da rodada 3 ---------- */

/** Meia-diagonal do losango. */
const R = 1.12;
const TAU = Math.PI * 2;
const Q = Math.PI / 4;
/** Lado do canvas WebGL. O maior losango do app tem 96 px: desenhamos com folga e reduzimos. */
const MAX = 512;

/* ---------- utilidades ---------- */

const cinza = (v: number) => new THREE.Color().setRGB(v, v, v, THREE.SRGBColorSpace);
const chapado = (v: number) => new THREE.MeshBasicMaterial({ color: cinza(v), toneMapped: false });
/** Flutuação de -1 a 1, mais demorada no alto. */
const boia = (t: number, T: number) => {
  const a = (t / T) * TAU;
  return (Math.sin(a) + 0.12 * Math.sin(2 * a - Math.PI)) / 1.06;
};

/** Estúdio procedural: só painéis de luz neutra, virados para o centro. */
function estudio(paineis: number[][], fundo = 0.02): THREE.Texture {
  const s = new THREE.Scene();
  s.background = cinza(fundo);
  for (const [x, y, z, w, h, i] of paineis) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(i, i, i), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
  }
  // Guarda o alvo: descartar só a textura deixa para trás o framebuffer onde o mapa foi gerado.
  const alvo = pmrem!.fromScene(s, 0.015);
  alvos.push(alvo);
  solta(s);
  return alvo.texture;
}

/** Os alvos dos mapas de ambiente, para `libera()` devolver todos. */
const alvos: THREE.WebGLRenderTarget[] = [];

function quadrado(lado: number, raio: number) {
  const a = lado / 2;
  const s = new THREE.Shape();
  s.moveTo(-a + raio, -a);
  s.lineTo(a - raio, -a);
  s.quadraticCurveTo(a, -a, a, -a + raio);
  s.lineTo(a, a - raio);
  s.quadraticCurveTo(a, a, a - raio, a);
  s.lineTo(-a + raio, a);
  s.quadraticCurveTo(-a, a, -a, a - raio);
  s.lineTo(-a, -a + raio);
  s.quadraticCurveTo(-a, -a, -a + raio, -a);
  return s;
}

/** Placa quadrada chanfrada, centrada; meia-diagonal = r. */
function placa(r: number, esp: number, chanfro: number) {
  const lado = r * Math.SQRT2 - chanfro * 2;
  const g = new THREE.ExtrudeGeometry(quadrado(lado, 0.04), { depth: esp, bevelThickness: chanfro, bevelSize: chanfro, bevelSegments: 1, curveSegments: 4 });
  g.center();
  return g;
}

/** Facetas com luz parada em relação à câmera: sem reflexo, sem brilho e sem claro que passeia. */
function facetas(base: number, kx: number, ky: number) {
  return new THREE.ShaderMaterial({
    uniforms: { base: { value: base }, kx: { value: kx }, ky: { value: ky } },
    vertexShader: "varying vec3 v; void main(){ vec4 q = modelViewMatrix*vec4(position,1.); v = q.xyz; gl_Position = projectionMatrix*q; }",
    fragmentShader: `uniform float base, kx, ky; varying vec3 v;
      void main(){ vec3 n = normalize(cross(dFdx(v), dFdy(v)));
        gl_FragColor = vec4(vec3(base - kx*n.x + ky*n.y), 1.); }`,
  });
}

/** Devolve geometria, material e mapa de uma cena que não serve mais. */
function solta(no: THREE.Object3D) {
  no.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose?.();
    const material = m.material;
    for (const x of Array.isArray(material) ? material : material ? [material] : []) x.dispose();
  });
  const cena = no as THREE.Scene;
  (cena.environment as THREE.Texture | null)?.dispose?.();
}

/* ---------- chão: claridade ampla e sombra que reage à altura ---------- */

type Uniformes = Record<string, { value: number }>;
type Chao = { o: THREE.Mesh; fundo: THREE.Mesh; u: Uniformes };

function chao(): Chao {
  const u: Uniformes = { h: { value: 0.5 }, larg: { value: 1 }, luz: { value: 0.1 }, esc: { value: 1 }, lado: { value: MAX }, alfa: { value: 1 } };
  // Claridade ampla, simétrica e muito difusa na parte de baixo do quadro: não é foco nem disco.
  // Sai em cor já multiplicada pelo alfa, porque o fundo do canvas é transparente.
  const fundo = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: u,
      depthWrite: false,
      depthTest: false,
      // mistura na mão: assim a claridade continua sendo desenhada antes da peça, e não por cima
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      vertexShader: "void main(){ gl_Position = vec4(position.xy, 0., 1.); }",
      fragmentShader: `uniform float luz, lado;
        void main(){
          vec2 p = gl_FragCoord.xy / lado;
          vec2 a = (p - vec2(.5, .24)) / vec2(.29, .27);
          float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233)))*43758.5453);
          float c = max(0., luz * exp(-dot(a, a)) * smoothstep(0., .2, p.y) + (n-.5)/255.);
          gl_FragColor = vec4(vec3(c), c);
        }`,
    }),
  );
  fundo.renderOrder = -1;
  fundo.frustumCulled = false;
  // Sombra: só escurece, macia, logo abaixo da peça.
  const o = new THREE.Mesh(
    new THREE.PlaneGeometry(7, 7),
    new THREE.ShaderMaterial({
      uniforms: u,
      transparent: true,
      depthWrite: false,
      vertexShader: "varying vec2 p; void main(){ p = vec2(position.x, -position.y); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: `uniform float h, larg, esc, alfa; varying vec2 p;
        void main(){
          vec2 b = (p/esc - vec2(0., .02))/(vec2(.56, .4) * (.86 + .28*h) * larg);
          float s = exp(-pow(dot(b, b), 1.1));
          float a = alfa * s * (.96 - .34*h);
          gl_FragColor = vec4(vec3(3./255.) * a, a);
        }`,
    }),
  );
  o.rotation.x = -Math.PI / 2 + 0.2;
  o.position.y = -1.66;
  return { o, u, fundo };
}

/* ---------- cenas ---------- */

/**
 * `peca` é o que o gesto do estado mexe (salto, tremor, flutuação); `corpo` é o que a peça mexe
 * por dentro e onde fica a inclinação própria dela. Assim um gesto só serve às quatro peças.
 */
type Palco = { scene: THREE.Scene; chao: Chao; peca: THREE.Group; corpo: THREE.Group };
type Cena = Palco & {
  /**
   * Põe a peça no ponto `t` (segundos) do `movimento` pedido. `desde` é há quanto tempo o estado
   * entrou, também em segundos, e trava em PASSAGEM: serve para a peça abrir ao começar e fechar
   * ao parar sem pulo. Quem não tem passagem nenhuma pode ignorá-lo.
   */
  anda: (t: number, pequeno: boolean, movimento: Movimento, desde: number) => void;
  /** Tom do contorno: claro sobre escuro, escuro sobre claro. */
  tom: (claro: boolean, estado: EstadoDoLosango) => void;
  solta: () => void;
};

function base(env: THREE.Texture | null): Palco {
  const scene = new THREE.Scene();
  if (env) scene.environment = env;
  const c = chao();
  scene.add(c.fundo, c.o);
  const peca = new THREE.Group();
  const corpo = new THREE.Group();
  peca.add(corpo);
  scene.add(peca);
  return { scene, chao: c, peca, corpo };
}

function flutua(s: Palco, t: number, T: number, amp: number, larg = 1) {
  const b = boia(t, T);
  s.peca.position.y = b * amp;
  s.chao.u.h.value = 0.5 + 0.5 * b;
  s.chao.u.larg.value = larg;
}

/* ---------- o movimento ---------- */

/**
 * A flutuação: compasso e altura. É uma só, igual para as quatro peças e para todos os estados.
 * O salto do "terminou", o tremor do "erro" e o quase parado do "dormindo" saíram por ora, à
 * espera dos protótipos novos: quando chegarem, viram movimentos novos na lista das peças.
 */
const FLUTUACAO = { T: 5.2, amp: 0.13 };

/** O gesto de fora, comum a todas as peças: sobe e desce devagar e acerta a sombra. */
function gesto(s: Palco, t: number) {
  s.peca.position.set(0, 0, 0);
  s.peca.rotation.set(0, 0, 0);
  s.chao.u.larg.value = 1;
  flutua(s, t, FLUTUACAO.T, FLUTUACAO.amp);
}

/**
 * O relógio de dentro da peça: corre com o tempo quando o movimento é "gira" e fica parado na
 * `pose` de repouso dela quando é só flutuar. Movimento novo entra aqui e na lista das peças.
 */
function relogio(t: number, movimento: Movimento, pose: number): number {
  return movimento === "gira" ? t : pose;
}

/* ---------- 5. Lâminas ---------- */

/** Uma volta inteira do giro, em quatro passos de um quarto de volta. */
const T5 = 1.6;
const macio = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, x)));

/**
 * Pose de repouso das Lâminas: a pilha fechada, lâminas alinhadas. Qualquer ponto do relógio serve,
 * porque fechada a peça fica igual em qualquer passo do giro (um quarto de volta de uma placa
 * quadrada é a mesma figura). É esta a pose que a reserva sem WebGL e a miniatura das
 * Configurações copiam.
 */
export const REPOUSO_5 = 0;

/**
 * Quanto cada lâmina se desencontra da vizinha, no plano da tela: é o leque, e ele só existe
 * girando. Fechada, a pilha fica alinhada — a espessura vem do vão entre as lâminas e dos
 * filetes das bordas, não do leque.
 */
const LEQUE = 0.17;

/**
 * O vão entre uma lâmina e a vizinha. É sempre o mesmo, aberta ou fechada: é o que dá espessura
 * à pilha e o que faz, mesmo em 20 px, uma peça em camadas em vez de um quadrado chapado.
 */
const VAO = 0.2;

function laminas(): Cena {
  const s = base(estudio([[-5, 4, 3, 4, 6, 2.5], [5, -1, 3, 1, 8, 2], [0, 5, -3, 8, 2, 2]]));
  const chave = new THREE.DirectionalLight(0xffffff, 1.4);
  chave.position.set(3, 4, 5);
  s.scene.add(chave);
  const N = 7;
  const L: { m: THREE.Mesh; fio: THREE.LineSegments; f: number }[] = [];
  for (let k = 0; k < N; k++) {
    const g = placa(R * (1 - 0.025 * k), 0.07, 0.018);
    const m = new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ metalness: 0.2, roughness: 0.34 }));
    s.corpo.add(m);
    // filete na borda de cada camada, para separar uma da outra
    const fio = new THREE.LineSegments(new THREE.EdgesGeometry(g, 30), new THREE.LineBasicMaterial({ transparent: true, opacity: 0 }));
    m.add(fio);
    L.push({ m, fio, f: k / (N - 1) });
  }
  let tomAtual = "";
  return {
    ...s,
    tom(claro) {
      const k = String(claro);
      if (k === tomAtual) return;
      tomAtual = k;
      for (const { m, fio, f } of L) {
        const v = claro ? 0.34 - 0.27 * Math.pow(f, 0.7) : 0.96 - 0.78 * Math.pow(f, 0.7);
        const mat = m.material as THREE.MeshPhysicalMaterial;
        mat.color = cinza(v);
        mat.emissive = cinza(!claro && f === 0 ? 0.34 : 0);
        (fio.material as THREE.LineBasicMaterial).color = cinza(claro ? Math.max(0, v - 0.2) : Math.min(1, v * 0.6 + 0.42));
      }
    },
    anda(t, pequeno, movimento, desde) {
      gesto(s, t);
      // Dois estados, e só dois: FECHADA, a pilha alinhada que só flutua, e GIRANDO, enquanto o bot
      // trabalha. As lâminas giram em Z, no plano da tela: nenhum movimento as mostra de perfil.
      const girando = movimento === "gira";
      // `desde` é quanto tempo faz que o estado entrou. `peso` sai de 0 (fechada) a 1 (girando) ao
      // começar, e de 1 a 0 ao parar — é ele que abre e fecha o leque sem pulo nenhum.
      const andar = macio(desde / PASSAGEM);
      const peso = girando ? andar : 1 - andar;
      // Ao fechar, o relógio do giro congela no instante da troca (`t - desde`): a peça fecha onde
      // estava, em vez de voltar correndo para a pose de repouso.
      const u = girando ? t : t - desde;
      const meio = (N / 2) * VAO;
      // No pequeno aparecem três lâminas (k = 0, 3 e 6): menos placas, mais desencontradas, para
      // ainda se ver uma a uma em 20 px.
      const leque = LEQUE * (pequeno ? 1.5 : 1) * peso;
      L.forEach(({ m, fio }, k) => {
        const x = u / T5 - k * 0.045;
        const i = Math.floor(x);
        // Fechada, a lâmina para no passo inteiro: um quarto de volta de uma placa quadrada é a
        // mesma figura, então a pose de descanso é sempre igual, não importa onde o giro parou.
        const passo = i + macio((x - i) / 0.72) * peso;
        m.rotation.z = Q + passo * (Math.PI / 2) + leque * (k - (N - 1) / 2);
        m.position.z = meio - k * VAO - VAO / 2;
        m.visible = !pequeno || k % 3 === 0;
        // Fechada, quem separa uma camada da outra é o filete da borda: ele aparece mais.
        (fio.material as THREE.LineBasicMaterial).opacity = 0.8 - 0.25 * peso;
      });
      // A inclinação é a mesma sempre, e tem piso: de frente demais, as lâminas se escondem umas
      // nas outras e a pilha vira um quadrado chapado.
      s.corpo.rotation.set(0.12, -0.5, 0);
    },
    solta: () => solta(s.scene),
  };
}

/* ---------- 6A e 6B. Aresta de luz ---------- */

/** Pose de repouso da jaula: três quartos, nem de frente nem de perfil. */
const REPOUSO_6 = 0.58;

function aresta(comCristal: boolean): Cena {
  const s = base(estudio([[-5, 3, 3, 1, 8, 3], [5, 1, 2, 0.6, 8, 2], [-2, 4, 5, 4, 2.5, 1.6], [3, -2, 5, 1, 5, 0.7]], 0.08));
  const luz = chapado(0.86);
  const V = [[R, 0, 0], [0, R, 0], [-R, 0, 0], [0, -R, 0], [0, 0, R * 0.62], [0, 0, -R * 0.62]].map((v) => new THREE.Vector3(v[0], v[1], v[2]));
  const E = [[0, 1], [1, 2], [2, 3], [3, 0], [0, 4], [1, 4], [2, 4], [3, 4], [0, 5], [1, 5], [2, 5], [3, 5]];
  const jaula = new THREE.Group();
  s.corpo.add(jaula);
  const tubos = E.map(([a, b], i) => {
    const d = V[b].clone().sub(V[a]);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, d.length(), 10, 1), luz);
    jaula.add(m);
    m.position.copy(V[a]).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    return { m, contorno: i < 4 };
  });
  const nos = V.map((v) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), luz);
    jaula.add(m);
    m.position.copy(v);
    return m;
  });
  // O cristal de dentro. A placa cinza que girava no fundo da rodada 3 não existe mais:
  // nenhuma peça leva quadrado nenhum por trás (seção 2 do contrato).
  const miolo = new THREE.Mesh(new THREE.OctahedronGeometry(R * 0.52, 0), facetas(0.47, 0.17, 0.2));
  s.corpo.add(miolo);
  miolo.visible = comCristal;
  let tomAtual = "";
  return {
    ...s,
    tom(claro) {
      const k = String(claro);
      if (k === tomAtual) return;
      tomAtual = k;
      luz.color = cinza(claro ? 0.17 : 0.86);
      (miolo.material as THREE.ShaderMaterial).uniforms.base.value = claro ? 0.36 : 0.47;
    },
    anda(t, pequeno, movimento) {
      const g = pequeno ? 2.8 : 1;
      tubos.forEach(({ m, contorno }) => {
        const r = (contorno ? 0.038 : 0.014) * g;
        m.scale.set(r, 1, r);
        m.visible = !pequeno || contorno;
      });
      nos.forEach((n, i) => {
        n.scale.setScalar((i < 4 ? 0.055 : comCristal ? 0.03 : 0.014) * g);
        n.visible = i < 4 || (comCristal && !pequeno);
      });
      miolo.scale.setScalar(pequeno ? 1.15 : 1);
      gesto(s, t);
      // Parada, fica na pose de repouso. Se um dia esta peça ganhar um movimento de girar, a
      // jaula bamboleia e o cristal de dentro roda ao contrário — é vaivém, e não giro inteiro:
      // a jaula tem quatro pontas e, de perfil, duas delas somem.
      const u = relogio(t, movimento, REPOUSO_6);
      jaula.rotation.y = Math.sin((u / 7) * TAU) * 0.55;
      miolo.rotation.y = -(u / 6.4) * TAU + 0.4;
    },
    solta: () => solta(s.scene),
  };
}

/* ---------- 6C. Só o cristal ---------- */

function lapidado(raio: number, fundo: number, corte: number) {
  const V = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1]].map((v) => new THREE.Vector3(v[0], v[1], v[2]));
  const P: THREE.Vector3[] = [];
  const escala = new THREE.Vector3(raio, raio, raio * fundo);
  V.forEach((a) => V.forEach((b) => { if (Math.abs(a.dot(b)) < 0.5) P.push(a.clone().lerp(b, corte).multiply(escala)); }));
  V.forEach((a) => P.push(a.clone().multiplyScalar(1 - corte * 0.55).multiply(escala)));
  return new ConvexGeometry(P);
}

function cristal(): Cena {
  const s = base(null);
  const joia = new THREE.Mesh(lapidado(R * 1.12, 0.74, 0.06), facetas(0.27, 0.13, 0.15));
  s.corpo.add(joia);
  // Contorno: casca um pouco maior, só com as faces de trás, num cinza único em toda a volta.
  const casca = new THREE.Mesh(joia.geometry, new THREE.MeshBasicMaterial({ toneMapped: false, side: THREE.BackSide }));
  s.corpo.add(casca);
  let tomAtual = "";
  return {
    ...s,
    tom(claro, estado) {
      const k = `${claro}|${estado}`;
      if (k === tomAtual) return;
      tomAtual = k;
      // a raiva quer contorno bem marcado; sobre superfície clara, ele escurece em vez de clarear
      (casca.material as THREE.MeshBasicMaterial).color = cinza(claro ? (estado === "raiva" ? 0.02 : 0.12) : estado === "raiva" ? 0.96 : 0.72);
      (joia.material as THREE.ShaderMaterial).uniforms.base.value = claro ? 0.33 : 0.27;
    },
    anda(t, pequeno, movimento) {
      casca.scale.setScalar(pequeno ? 1.12 : 1.025);
      s.peca.scale.setScalar(pequeno ? 0.9 : 1);
      gesto(s, t);
      // Um balanço, e não um giro inteiro: de perfil a peça fica estreita e vira um risco.
      // Ela precisa ficar sempre larga e calma.
      const u = relogio(t, movimento, REPOUSO_6);
      joia.rotation.y = 0.36 + Math.sin((u / 7) * TAU) * 0.42;
      casca.rotation.y = joia.rotation.y;
    },
    solta: () => solta(s.scene),
  };
}

const CONSTRUTORES: Record<PecaDoLosango, () => Cena> = {
  "5": laminas,
  "6A": () => aresta(true),
  "6B": () => aresta(false),
  "6C": cristal,
};

/* ---------- o único contexto WebGL do app ---------- */

const camera = new THREE.PerspectiveCamera(25, 1, 0.1, 50);
function enquadra(pequeno: boolean) {
  const alvo = pequeno ? -0.25 : -0.27;
  const alt = pequeno ? 3.2 : 4.15;
  const d = alt / 2 / Math.tan((camera.fov * Math.PI) / 360);
  camera.position.set(0, alvo + d * 0.19, d * 0.982);
  camera.lookAt(0, alvo, 0);
}

let renderizador: THREE.WebGLRenderer | null = null;
let pmrem: THREE.PMREMGenerator | null = null;
let avisa: ((ativo: boolean) => void) | null = null;
let meio: HTMLCanvasElement | null = null;
const cenas = new Map<PecaDoLosango, Cena>();

/** Quem desenha fica sabendo quando o contexto se perde (`false`) e quando volta (`true`). */
export function avisaDoContexto(ouvinte: (ativo: boolean) => void) {
  avisa = ouvinte;
}

/** Liga o contexto WebGL, um só para o app inteiro. `false` = não dá para desenhar aqui. */
export function liga(): boolean {
  if (renderizador) return true;
  if (typeof document === "undefined") return false;
  try {
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setPixelRatio(1);
    r.setSize(MAX, MAX, false);
    r.setClearColor(0x000000, 0);
    r.toneMapping = THREE.ACESFilmicToneMapping;
    // Contexto perdido: a reserva entra no lugar e, pouco depois, o motor nasce de novo do zero.
    // Não dá para esperar pelo "restored": quem solta o contexto aqui é o próprio `libera()`, e o
    // canvas perdido some sem deixar rastro. Quem reconstrói é o lado de fora, pelo `avisa`.
    r.domElement.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      if (soltandoDeProposito) return;
      libera();
      avisa?.(false);
    });
    renderizador = r;
    pmrem = new THREE.PMREMGenerator(r);
    return true;
  } catch {
    return false;
  }
}

/** Ligado enquanto somos nós que estamos soltando o contexto, para o aviso de perda não reentrar. */
let soltandoDeProposito = false;

/** Devolve o contexto, as cenas e a memória: ninguém mais tem losango na tela. */
export function libera() {
  for (const c of cenas.values()) c.solta();
  cenas.clear();
  for (const a of alvos) a.dispose();
  alvos.length = 0;
  pmrem?.dispose();
  pmrem = null;
  soltandoDeProposito = true;
  try {
    // `dispose()` sozinho não devolve o contexto GL: só limpa os caches de JS. Sem isto, cada ida e
    // volta da tela abandona um contexto, e o navegador só aguenta uns dezesseis.
    renderizador?.forceContextLoss();
  } catch {
    // nada: alguns navegadores não têm a extensão, e aí o contexto cai com o canvas
  }
  soltandoDeProposito = false;
  renderizador?.dispose();
  renderizador = null;
  if (meio) meio.width = meio.height = 0;
  meio = null;
}

function pega(peca: PecaDoLosango): Cena {
  let c = cenas.get(peca);
  if (!c) cenas.set(peca, (c = CONSTRUTORES[peca]()));
  return c;
}

/**
 * Desenha `peca` no ponto `t` do movimento que ela faz em `estado`, dentro de `ctx` (um canvas 2D
 * de `lado` px). Qualquer peça desenha qualquer estado: a peça é a figura, o estado escolhe o
 * movimento, e quem diz qual movimento é a lista das peças.
 * `pequeno` é a figurinha: traço mais grosso, enquadramento mais justo e redução em dois passos.
 * Devolve `false` quando não dá para desenhar — aí quem chamou mostra a reserva.
 */
export function desenhaPeca(
  peca: PecaDoLosango,
  estado: EstadoDoLosango,
  ctx: CanvasRenderingContext2D,
  lado: number,
  pequeno: boolean,
  t: number,
  claro: boolean,
  desde = PASSAGEM,
): boolean {
  if (!liga() || !renderizador) return false;
  const r3 = renderizador;
  const cena = pega(peca);
  const r = Math.min(MAX, Math.max(32, Math.round(lado) * (pequeno ? 4 : 2)));
  cena.tom(claro, estado);
  cena.anda(t, pequeno, movimentoDaPeca(peca, estado), desde);
  if (pequeno) cena.peca.position.y *= 0.45;
  enquadra(pequeno);
  const u = cena.chao.u;
  u.luz.value = pequeno ? 0.19 : 0.125;
  u.lado.value = r;
  u.esc.value = pequeno ? 0.76 : 1;
  // sobre superfície clara a claridade do chão não existe e a sombra é mais leve
  u.alfa.value = claro ? 0.4 : 1;
  cena.chao.fundo.visible = !claro;
  // no pequeno o quadro é mais justo: chão mais alto e menor, para a frente não ser cortada
  cena.chao.o.position.y = pequeno ? -1.48 : -1.66;
  r3.setViewport(0, 0, r, r);
  r3.setScissor(0, 0, r, r);
  r3.setScissorTest(true);
  r3.render(cena.scene, camera);
  const tela = r3.domElement;
  ctx.clearRect(0, 0, lado, lado);
  ctx.imageSmoothingEnabled = true;
  if (!pequeno) {
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(tela, 0, MAX - r, r, r, 0, 0, lado, lado);
    return true;
  }
  // reduz pela metade duas vezes (média de área): o traço fino não falha em 20 e 24 px
  const m = Math.max(1, Math.round(r / 2));
  const entre = (meio ||= document.createElement("canvas"));
  entre.width = entre.height = m;
  const c = entre.getContext("2d");
  if (!c) return false;
  c.imageSmoothingQuality = "low";
  c.drawImage(tela, 0, MAX - r, r, r, 0, 0, m, m);
  ctx.imageSmoothingQuality = "low";
  ctx.drawImage(entre, 0, 0, m, m, 0, 0, lado, lado);
  return true;
}
