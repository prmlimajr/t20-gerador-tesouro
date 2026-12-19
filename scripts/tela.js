/**
 * Tela do tesouro: baú animado + lista do conteúdo.
 * Desenhada em todos os clientes a partir do estado salvo nas configurações do mundo.
 */
import { MODULE_ID, ROTULO_TESOURO, SIMBOLO, valorDaEntrada, valorTotal } from "./gerador.js";
import * as A from "./acoes.js";
import { descricaoDetalhe } from "./prontos.js";

const fmt = (n) => Number(n ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 });

let raiz = null;
let idMostrado = null;
let fechadoLocal = null; // jogador fechou a tela deste tesouro
let editando = false;
let minimizado = false; // cada um minimiza a própria tela; só o mestre fecha para todos
const vistos = new Set();
const escolhaRerrolagem = new Map(); // bloco → jogador escolhido no seletor do mestre (antes de liberar)

/* -------------------------------------------- */
/*  Arte do baú (SVG)                           */
/* -------------------------------------------- */

const SVG_BAU = `
<svg class="t20t-bau" viewBox="0 0 260 220" aria-hidden="true">
  <defs>
    <linearGradient id="t20t-madeira" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#9a6332"/><stop offset="1" stop-color="#5a3517"/>
    </linearGradient>
    <linearGradient id="t20t-madeira-esc" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3a210e"/><stop offset="1" stop-color="#2a170a"/>
    </linearGradient>
    <linearGradient id="t20t-ouro" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fff0a8"/><stop offset=".45" stop-color="#e8b730"/><stop offset="1" stop-color="#a87400"/>
    </linearGradient>
    <radialGradient id="t20t-brilho" cx=".5" cy=".5" r=".5">
      <stop offset="0" stop-color="#fffbe0" stop-opacity="1"/><stop offset=".5" stop-color="#ffd75a" stop-opacity=".65"/><stop offset="1" stop-color="#ffb300" stop-opacity="0"/>
    </radialGradient>
    <clipPath id="t20t-clip-tampa"><path d="M34 118 L34 92 Q130 46 226 92 L226 118 Z"/></clipPath>
  </defs>

  <ellipse class="t20t-sombra" cx="130" cy="208" rx="104" ry="9" fill="#000" opacity=".45"/>

  <!-- tampa aberta (vista por dentro) -->
  <g class="t20t-tampa-dentro">
    <path d="M38 118 L54 34 Q130 16 206 34 L222 118 Z" fill="url(#t20t-madeira-esc)" stroke="#1d1007" stroke-width="3"/>
    <path d="M50 112 L63 44 Q130 29 197 44 L210 112" fill="none" stroke="#6b4421" stroke-width="2" opacity=".6"/>
    <rect x="58" y="40" width="14" height="76" fill="url(#t20t-ouro)" opacity=".85" transform="skewX(-6)"/>
    <rect x="198" y="40" width="14" height="76" fill="url(#t20t-ouro)" opacity=".85" transform="skewX(6) translate(-24 0)"/>
  </g>

  <ellipse class="t20t-luz" cx="130" cy="116" rx="110" ry="40" fill="url(#t20t-brilho)"/>

  <!-- tesouro dentro do baú -->
  <g class="t20t-pilha">
    <ellipse cx="130" cy="121" rx="90" ry="12" fill="#c98f12"/>
    <g fill="url(#t20t-ouro)" stroke="#9a6a00" stroke-width="1.2">
      <ellipse cx="70" cy="114" rx="9" ry="5"/><ellipse cx="88" cy="109" rx="9" ry="5"/><ellipse cx="104" cy="113" rx="9" ry="5"/>
      <ellipse cx="122" cy="106" rx="9" ry="5"/><ellipse cx="140" cy="110" rx="9" ry="5"/><ellipse cx="158" cy="105" rx="9" ry="5"/>
      <ellipse cx="174" cy="112" rx="9" ry="5"/><ellipse cx="190" cy="115" rx="9" ry="5"/><ellipse cx="96" cy="101" rx="9" ry="5"/>
      <ellipse cx="148" cy="98" rx="9" ry="5"/><ellipse cx="130" cy="95" rx="9" ry="5"/><ellipse cx="114" cy="100" rx="9" ry="5"/>
    </g>
    <polygon points="78,104 85,96 92,104 85,112" fill="#e0304a" stroke="#7a0f20"/>
    <polygon points="166,98 174,89 182,98 174,107" fill="#3a8bff" stroke="#173f80"/>
    <polygon points="134,88 140,81 146,88 140,95" fill="#3ccf7a" stroke="#14603a"/>
  </g>

  <!-- corpo -->
  <g class="t20t-corpo">
    <rect x="34" y="118" width="192" height="86" rx="8" fill="url(#t20t-madeira)" stroke="#3b220f" stroke-width="3"/>
    <line x1="36" y1="146" x2="224" y2="146" stroke="#4a2c12" stroke-width="2" opacity=".6"/>
    <line x1="36" y1="175" x2="224" y2="175" stroke="#4a2c12" stroke-width="2" opacity=".6"/>
    <rect x="52" y="118" width="16" height="86" fill="url(#t20t-ouro)" stroke="#8a6200"/>
    <rect x="192" y="118" width="16" height="86" fill="url(#t20t-ouro)" stroke="#8a6200"/>
    <rect x="34" y="194" width="192" height="10" rx="4" fill="url(#t20t-ouro)" stroke="#8a6200"/>
    <g fill="#7a5600"><circle cx="60" cy="130" r="2.2"/><circle cx="60" cy="160" r="2.2"/><circle cx="60" cy="188" r="2.2"/>
      <circle cx="200" cy="130" r="2.2"/><circle cx="200" cy="160" r="2.2"/><circle cx="200" cy="188" r="2.2"/></g>
    <rect x="113" y="118" width="34" height="32" rx="5" fill="url(#t20t-ouro)" stroke="#8a6200" stroke-width="1.5"/>
    <circle cx="130" cy="131" r="4.5" fill="#2a1a08"/><rect x="128" y="132" width="4" height="10" rx="1" fill="#2a1a08"/>
  </g>

  <!-- tampa fechada -->
  <g class="t20t-tampa-fora">
    <path d="M34 118 L34 92 Q130 46 226 92 L226 118 Z" fill="url(#t20t-madeira)" stroke="#3b220f" stroke-width="3"/>
    <g clip-path="url(#t20t-clip-tampa)">
      <rect x="52" y="40" width="16" height="80" fill="url(#t20t-ouro)" stroke="#8a6200"/>
      <rect x="192" y="40" width="16" height="80" fill="url(#t20t-ouro)" stroke="#8a6200"/>
      <path d="M34 92 Q130 46 226 92" fill="none" stroke="#3b220f" stroke-width="2" opacity=".5" transform="translate(0 12)"/>
    </g>
    <rect x="117" y="102" width="26" height="20" rx="4" fill="url(#t20t-ouro)" stroke="#8a6200" stroke-width="1.5"/>
  </g>
</svg>`;


/* -------------------------------------------- */
/*  Utilidades                                  */
/* -------------------------------------------- */

function el(tag, classe, html) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (html != null) e.innerHTML = html;
  return e;
}

function botao(icone, rotulo, aoClicar, { classe = "", desativado = false, titulo = "" } = {}) {
  const b = el("button", `t20t-btn ${classe}`, `${icone ? `<i class="fa-solid ${icone}"></i>` : ""}${rotulo ? `<span>${rotulo}</span>` : ""}`);
  b.type = "button";
  b.disabled = desativado;
  if (titulo) b.dataset.tooltip = titulo;
  b.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    aoClicar(ev);
  });
  return b;
}

const classeRaridade = (e) => (e.especifico ? "lendario" : e.categoria);

function textoEspacos(e) {
  if (e.categoria !== "riqueza" && e.espacos == null) return "";
  if (e.espacos == null) return "não carregável";
  return `${fmt(e.espacos)} ${e.espacos > 1 ? "espaços" : "espaço"}`;
}

const reduzirMovimento = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

const MOEDAS = [
  { chave: "to", nome: "Ouro" },
  { chave: "tp", nome: "Prata" },
  { chave: "tc", nome: "Cobre" }
];

const valorEntrada = valorDaEntrada;
const AVISO_MINIMO = "Há escolhas 2D pendentes: conta a opção mais barata de cada uma.";
const temEscolha = (estado) => estado.entradas.some((e) => e.categoria === "escolha");
const ehRiqueza = (e) => e.categoria === "riqueza";
const valorMoedas = (m) => m.tc / 10 + m.tp + m.to * 10;

function temConteudo(estado) {
  const m = estado.moedas ?? {};
  return Boolean(m.tc || m.tp || m.to || estado.entradas?.length);
}

/* -------------------------------------------- */
/*  Abertura (estilo videogame)                 */
/* -------------------------------------------- */

/*
 * Fases da abertura, cada uma uma classe na raiz:
 *   chegada  → o baú cai do alto e quica
 *   tremor   → treme cada vez mais forte, luz vazando pelas frestas
 *   abre     → a tampa explode, clarão na tela, raios girando, moedas e gemas saltando
 *   revela   → a câmera "atravessa" o baú e o painel do tesouro aparece
 * Clicar (ou Esc/Enter/Espaço) durante a abertura pula direto para o painel.
 */
const FASES = [
  ["chegada", 0],
  ["tremor", 650],
  ["abre", 1500],
  ["revela", 2500]
];
let temporizadores = [];

function limparTemporizadores() {
  temporizadores.forEach(clearTimeout);
  temporizadores = [];
}

function iniciarAbertura(estado, { jaChegou = false } = {}) {
  const vazio = !temConteudo(estado);
  // sem animação: painel direto, sem contagem (depois de desenhado o conteúdo)
  if (reduzirMovimento()) return void requestAnimationFrame(() => revelar(estado, { pulou: true, contar: false }));
  void raiz.offsetWidth; // aplica o estilo inicial antes das animações
  // baú que já estava na tela (fechado, esperando o jogador): começa no tremor
  const fases = jaChegou ? FASES.filter(([f]) => f !== "chegada").map(([f, t]) => [f, t - 650]) : FASES;
  for (const [fase, t] of fases) {
    temporizadores.push(
      setTimeout(() => {
        if (!raiz) return;
        if (fase === "revela") return revelar(estado);
        raiz.classList.add(fase);
        if (fase === "abre" && !vazio) explosao(estado);
      }, t)
    );
  }
  const pular = (ev) => {
    if (ev.type === "keydown" && !["Escape", "Enter", " "].includes(ev.key)) return;
    // minimizado: as teclas são do Foundry (ex.: Enter no chat)
    if (!raiz || minimizado || raiz.classList.contains("revela")) return;
    ev.preventDefault();
    revelar(estado, { pulou: true });
  };
  raiz.querySelector(".t20t-intro").addEventListener("pointerdown", pular);
  document.addEventListener("keydown", pular);
  raiz._pular = pular;
}

/*
 * Baú fechado: cai, pousa e fica vibrando até o jogador sorteado clicar nele.
 * O tesouro só é rolado quando ele abre.
 */
function iniciarEspera() {
  if (reduzirMovimento()) return void raiz.classList.add("chegada", "aguardando");
  void raiz.offsetWidth;
  raiz.classList.add("chegada");
  temporizadores.push(setTimeout(() => raiz?.classList.add("aguardando"), 650));
}

/** O jogador sorteado clicou no baú. */
function clicarBau(ev) {
  ev?.preventDefault?.();
  ev?.stopPropagation?.();
  if (!raiz?.classList.contains("abridor") || raiz.classList.contains("abrindo")) return;
  raiz.classList.add("abrindo");
  if (A.pedirAbertura() === false) return void raiz.classList.remove("abrindo");
  // se o mestre não responder, permite tentar de novo
  const r = raiz;
  setTimeout(() => r.isConnected && r.classList.contains("fechado") && r.classList.remove("abrindo"), 8000);
}

function atualizarIntro(estado) {
  const fechado = estado.fase === "fechado";
  const souAbridor = fechado && estado.abridor === game.user.id;
  raiz.classList.toggle("fechado", fechado);
  raiz.classList.toggle("abridor", souAbridor);

  const bau = raiz.querySelector(".t20t-bau-wrap");
  bau.tabIndex = souAbridor ? 0 : -1;
  if (souAbridor) {
    bau.setAttribute("role", "button");
    bau.setAttribute("aria-label", "Abrir o baú do tesouro");
  } else bau.removeAttribute("role");

  const chamada = raiz.querySelector(".t20t-intro-chamada");
  const nome = A.esc(estado.abridorNome ?? "Alguém");
  chamada.innerHTML = !fechado
    ? ""
    : souAbridor
      ? `<h2>Você encontrou o baú do tesouro!</h2><p><i class="fa-solid fa-hand-pointer"></i> Clique no baú para abri-lo.</p>`
      : `<h2>${nome} encontrou o baú do tesouro!</h2><p>Aguardando ${nome} abrir o baú…</p>`;

  const mestre = raiz.querySelector(".t20t-intro-mestre");
  mestre.replaceChildren();
  if (fechado && game.user.isGM) {
    if (!souAbridor) mestre.append(botao("fa-box-open", "Abrir agora", () => A.abrirBau(), { titulo: `Abre o baú no lugar de ${estado.abridorNome ?? "jogador"}` }));
    mestre.append(
      botao("fa-shuffle", "Sortear outro jogador", () => A.resortearAbridor(), {
        desativado: game.users.filter((u) => u.active && !u.isGM).length < 2
      }),
      botao("fa-xmark", "Cancelar", () => A.fecharTesouro(), { titulo: "Fecha o baú para todos" })
    );
  }

  if (!fechado) raiz.querySelector(".t20t-intro-texto").textContent = temConteudo(estado) ? "Tesouro!" : "Nada de valor...";
}

function revelar(estado, { pulou = false, contar = true } = {}) {
  if (!raiz || raiz.classList.contains("revela")) return;
  limparTemporizadores();
  if (raiz._pular) document.removeEventListener("keydown", raiz._pular);
  raiz.classList.add("chegada", "tremor", "abre", "revela");
  if (pulou) raiz.classList.add("pulou");
  // números contando quando o painel aparece
  const atraso = pulou ? 250 : 650;
  raiz.querySelectorAll("[data-contar]").forEach((s) => {
    const alvo = Number(s.dataset.contar);
    const prefixo = s.dataset.prefixo ?? "";
    if (contar) animarNumero(s, alvo, atraso, prefixo);
    else s.textContent = prefixo + fmt(alvo);
  });
}

function explosao(estado) {
  const palco = raiz.querySelector(".t20t-intro-palco");
  const gemas = estado.entradas.some(ehRiqueza) || estado.entradas.some((e) => ["magico", "superior"].includes(e.categoria));
  const n = 42;
  for (let i = 0; i < n; i++) {
    const gema = gemas && i % 4 === 0;
    const m = el("span", gema ? "t20t-gema" : "t20t-moeda");
    const ang = -Math.PI / 2 + (Math.random() * 2 - 1) * 1.25;
    const forca = 220 + Math.random() * 260;
    m.style.setProperty("--dx", `${Math.cos(ang) * forca}px`);
    m.style.setProperty("--dy", `${Math.sin(ang) * forca}px`);
    m.style.setProperty("--rot", `${(Math.random() * 2 - 1) * 720}deg`);
    m.style.animationDelay = `${Math.random() * 0.25}s`;
    if (gema) m.style.setProperty("--cor", ["#e0304a", "#3a8bff", "#3ccf7a", "#b36bff"][i % 4]);
    palco.append(m);
    setTimeout(() => m.remove(), 2400);
  }
}

function animarNumero(span, alvo, atraso, prefixo = "") {
  const inicio = performance.now() + atraso;
  const dur = 1200;
  const passo = (agora) => {
    if (!span.isConnected) return;
    const t = Math.min(1, Math.max(0, (agora - inicio) / dur));
    span.textContent = prefixo + fmt(Math.round(alvo * (1 - Math.pow(1 - t, 3))));
    if (t < 1) requestAnimationFrame(passo);
    else span.textContent = prefixo + fmt(alvo);
  };
  span.textContent = prefixo + "0";
  requestAnimationFrame(passo);
}

/* -------------------------------------------- */
/*  Construção                                  */
/* -------------------------------------------- */

function construir(estado) {
  raiz = el("div", "t20t-tela");
  raiz.id = "t20t-tela";
  const vazio = !temConteudo(estado);
  raiz.classList.toggle("vazio", vazio && estado.fase !== "fechado");

  // abertura
  const intro = el("div", "t20t-intro");
  const palco = el("div", "t20t-intro-palco");
  palco.append(el("div", "t20t-raios"), el("div", "t20t-aura"), el("div", "t20t-bau-wrap", SVG_BAU), el("div", "t20t-impacto"));
  const brilhos = el("div", "t20t-brilhos");
  for (let i = 0; i < 14; i++) {
    const s = el("span", "t20t-brilho", "✦");
    s.style.left = `${6 + Math.random() * 88}%`;
    s.style.top = `${4 + Math.random() * 70}%`;
    s.style.animationDelay = `${Math.random() * 1.6}s`;
    s.style.fontSize = `${10 + Math.random() * 16}px`;
    brilhos.append(s);
  }
  palco.append(brilhos);
  const bau = palco.querySelector(".t20t-bau-wrap");
  bau.addEventListener("click", clicarBau);
  bau.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" || ev.key === " ") clicarBau(ev);
  });
  intro.append(
    el("div", "t20t-intro-chamada"),
    palco,
    el("div", "t20t-intro-texto", vazio ? "Nada de valor..." : "Tesouro!"),
    el("div", "t20t-intro-mestre"),
    el("div", "t20t-intro-dica", "Clique para pular")
  );

  // painel
  const cartao = el("div", "t20t-cartao");
  cartao.setAttribute("role", "dialog");
  cartao.setAttribute("aria-label", vazio ? "Nada de valor" : "Tesouro encontrado");

  const hero = el("header", "t20t-hero");
  hero.append(el("div", "t20t-sobretitulo", "Sorteio de tesouros"), el("h1", "t20t-titulo"), el("p", "t20t-subtitulo"), el("div", "t20t-chip"));

  const corpo = el("div", "t20t-miolo");
  const resumo = el("div", "t20t-resumo");
  resumo.append(
    el("div", "t20t-resumo-titulo", `<h2>Resultado do sorteio</h2><p>Tabela Tesouro por ND</p>`),
    el("div", "t20t-valor-total")
  );
  const cartoes = el("div", "t20t-cartoes");
  cartoes.append(cartaoSecao("riquezas", "01", "Riquezas sorteadas"), cartaoSecao("itens", "02", "Itens sorteados"));

  corpo.append(
    resumo,
    el("div", "t20t-aviso"),
    cartoes,
    el("section", "t20t-detalhes t20t-bloco"),
    el("div", "t20t-conversoes"),
    el("footer", "t20t-barra")
  );
  cartao.append(hero, corpo);

  const canto = el("div", "t20t-canto");
  canto.append(botao("fa-window-minimize", "", () => alternarMinimizado(true), { classe: "t20t-minimizar", titulo: "Minimizar" }));
  const pilula = el("button", "t20t-pilula");
  pilula.type = "button";
  pilula.addEventListener("click", (ev) => {
    ev.preventDefault();
    alternarMinimizado(false);
  });

  raiz.append(intro, cartao, canto, pilula);
  document.body.append(raiz);
  atualizarIntro(estado);
  if (estado.fase === "fechado") iniciarEspera();
  else iniciarAbertura(estado);
}

/* -------------------------------------------- */
/*  Minimizar / expandir                        */
/* -------------------------------------------- */

function alternarMinimizado(valor) {
  if (!raiz) return;
  minimizado = valor;
  raiz.classList.toggle("minimizado", valor);
  raiz.querySelector(".t20t-pilula")?.classList.remove("novidade");
  atualizarPilula(A.estadoAtual());
}

/** Texto da pílula que fica na tela enquanto o tesouro está minimizado. */
function atualizarPilula(estado, { novidade = false } = {}) {
  const pilula = raiz?.querySelector(".t20t-pilula");
  if (!pilula) return;
  const nome = A.esc(estado.abridorNome ?? "Alguém");
  let texto;
  if (estado.fase === "fechado") {
    texto = estado.abridor === game.user.id ? "Você encontrou o baú do tesouro! Clique para abrir" : `Baú do tesouro · aguardando ${nome}`;
  } else if (estado.distribuido) texto = "Tesouro distribuído";
  else texto = `Tesouro · ND ${A.esc(estado.nd)}${estado.abertoPor ? ` · aberto por ${A.esc(estado.abertoPor)}` : ""}`;
  pilula.innerHTML = `<i class="fa-solid fa-gem"></i><span>${texto}</span><i class="fa-solid fa-up-right-and-down-left-from-center"></i>`;
  pilula.dataset.tooltip = "Expandir";
  pilula.classList.toggle("chamando", estado.fase === "fechado" && estado.abridor === game.user.id);
  if (novidade && minimizado) pilula.classList.add("novidade");
}

function desenharHero(estado) {
  const vazio = !temConteudo(estado);
  raiz.classList.toggle("vazio", vazio && estado.fase !== "fechado");
  const cartao = raiz.querySelector(".t20t-cartao");
  cartao.setAttribute("aria-label", vazio ? "Nada de valor" : "Tesouro encontrado");
  raiz.querySelector(".t20t-titulo").textContent = vazio ? "Nada de valor..." : "Tesouro encontrado!";
  raiz.querySelector(".t20t-subtitulo").textContent = vazio
    ? "Nenhuma rolagem resultou em tesouro."
    : "Confira as riquezas e os itens antes de distribuí-los.";
  const partes = [`ND ${A.esc(estado.nd)}`, `Tesouro ${A.esc(ROTULO_TESOURO[estado.tipo] ?? estado.tipo)}`];
  if (estado.abertoPor) partes.push(`Aberto por ${A.esc(estado.abertoPor)}`);
  raiz.querySelector(".t20t-chip").innerHTML = partes.join(" · ");
}

function cartaoSecao(tipo, numero, titulo) {
  const s = el("section", `t20t-secao t20t-bloco t20t-secao-${tipo}`);
  s.append(
    el("div", "t20t-secao-cab", `<span class="numero">${numero}</span><h3>${titulo}</h3><span class="t20t-secao-total"></span>`),
    el("div", "t20t-secao-conteudo")
  );
  return s;
}

/* -------------------------------------------- */
/*  Conteúdo                                    */
/* -------------------------------------------- */

function contador(valor, primeira, prefixo = "") {
  const s = el("span", "t20t-num", prefixo + fmt(valor));
  if (primeira && valor) {
    s.dataset.contar = valor;
    s.dataset.prefixo = prefixo;
    s.textContent = prefixo + "0";
  }
  return s;
}

function desenharResumo(estado, primeira) {
  const caixa = raiz.querySelector(".t20t-valor-total");
  const minimo = temEscolha(estado);
  caixa.replaceChildren(el("span", "rotulo", minimo ? "Valor estimado mínimo" : "Valor estimado"), contador(valorTotal(estado), primeira, "T$ "));
  caixa.title = minimo ? AVISO_MINIMO : "";
}

function desenharRiquezas(estado, primeira) {
  const secao = raiz.querySelector(".t20t-secao-riquezas");
  const m = estado.moedas;
  const riquezas = estado.entradas.filter(ehRiqueza);
  const total = valorMoedas(m) + riquezas.reduce((s, e) => s + valorEntrada(e), 0);
  secao.querySelector(".t20t-secao-total").replaceChildren(contador(total, primeira, "T$ "));

  const conteudo = secao.querySelector(".t20t-secao-conteudo");
  conteudo.replaceChildren();
  const gm = game.user.isGM;
  const moedas = el("div", "t20t-moedas");
  for (const { chave, nome } of MOEDAS) {
    const tile = el("div", `t20t-moeda-tile ${chave}${m[chave] ? " tem" : ""}`);
    const linha = el("div", "t20t-moeda-valor");
    if (gm && editando && !estado.distribuido) {
      const inp = el("input");
      inp.type = "number";
      inp.min = "0";
      inp.step = "1";
      inp.value = m[chave];
      inp.setAttribute("aria-label", `${nome} (${SIMBOLO[chave]})`);
      inp.addEventListener("change", () => A.definirMoeda(chave, inp.value));
      linha.append(inp);
    } else linha.append(contador(m[chave], primeira));
    linha.append(el("span", "simbolo", SIMBOLO[chave]));
    tile.append(linha, el("div", "t20t-moeda-nome", nome));
    moedas.append(tile);
  }
  conteudo.append(moedas);

  if (riquezas.length) {
    const lista = el("ol", "t20t-lista");
    riquezas.forEach((e, i) => lista.append(marcarEntrada(linhaEntrada(e), e, i, primeira)));
    conteudo.append(lista);
  } else conteudo.append(el("p", "t20t-nota", "Nenhuma riqueza adicional sorteada."));
}

function desenharItens(estado, primeira) {
  const secao = raiz.querySelector(".t20t-secao-itens");
  const itens = estado.entradas.filter((e) => !ehRiqueza(e));
  const total = itens.reduce((s, e) => s + valorEntrada(e), 0);
  const caixaTotal = secao.querySelector(".t20t-secao-total");
  caixaTotal.replaceChildren(contador(total, primeira, temEscolha(estado) ? "mín. T$ " : "T$ "));
  caixaTotal.title = temEscolha(estado) ? AVISO_MINIMO : "";

  const conteudo = secao.querySelector(".t20t-secao-conteudo");
  conteudo.replaceChildren();
  if (!itens.length) {
    conteudo.append(el("p", "t20t-nota", "Nenhum item sorteado."));
    return;
  }
  const lista = el("ol", "t20t-lista");
  const base = estado.entradas.filter(ehRiqueza).length;
  itens.forEach((e, i) => {
    const li = e.categoria === "escolha" ? linhaEscolha(e) : linhaEntrada(e);
    lista.append(marcarEntrada(li, e, base + i, primeira));
  });
  const qtd = itens.reduce((s, e) => s + (e.categoria === "escolha" ? 1 : e.quantidade ?? 1), 0);
  conteudo.append(lista, el("p", "t20t-nota", `${qtd} ${qtd === 1 ? "item sorteado" : "itens sorteados"}`));
}

/** Entrada nova: anima a chegada (no primeiro desenho, em sequência, como um "loot drop"). */
function marcarEntrada(li, e, ordem, primeira) {
  if (!vistos.has(e.id)) {
    li.classList.add("entrando");
    li.style.setProperty("--atraso", primeira ? `${1.05 + ordem * 0.16}s` : "0s");
    vistos.add(e.id);
  }
  return li;
}

function linhaEntrada(e, { acoes = true } = {}) {
  const li = el("li", `t20t-item cat-${classeRaridade(e)}`);
  li.dataset.id = e.id;

  const qtd = el("div", "t20t-item-qtd", `${fmt(e.quantidade ?? 1)}×`);
  qtd.dataset.tooltip = CATEGORIA_ROTULO[classeRaridade(e)] ?? "";
  const txt = el("div", "t20t-item-texto");
  const nome = el("div", "t20t-item-nome");
  const link = el("a", "t20t-item-link", A.esc(e.nome));
  link.dataset.tooltip = "Ver descrição";
  link.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    A.verItem(e);
  });
  nome.append(link);
  txt.append(nome);
  const sub = [A.esc(e.rotulo ?? ""), e.ref ? A.esc(e.ref) : ""].filter(Boolean).join(" · ");
  if (sub) txt.append(el("div", "t20t-item-rotulo", sub));
  if (e.detalhes?.length) {
    const chips = el("div", "t20t-item-detalhes");
    for (const d of e.detalhes) {
      const chip = el("span", null, A.esc(d));
      const dica = descricaoDetalhe(e, d);
      if (dica) {
        chip.classList.add("com-dica");
        chip.dataset.tooltipHtml = dica;
        chip.dataset.tooltipClass = "t20t-dica";
        chip.dataset.tooltipDirection = "UP";
      }
      chips.append(chip);
    }
    txt.append(chips);
  }

  const dir = el("div", "t20t-item-valor");
  if (e.valor != null) dir.append(el("strong", null, `T$ ${fmt(e.valor * (e.quantidade ?? 1))}`));
  // superior/mágico: mostra de onde vem o valor (item + melhorias ou encantos)
  if (["superior", "magico"].includes(e.categoria) && e.valorAuto && e.valor != null) {
    const extra = e.valor - (e.precoBase ?? 0);
    const nomeExtra = e.categoria === "superior" ? "melhorias" : "encantos";
    dir.append(el("small", "t20t-item-composicao", e.precoBase != null ? `item T$ ${fmt(e.precoBase)} + ${nomeExtra} T$ ${fmt(extra)}` : `só ${nomeExtra} (preço do item não encontrado)`));
  }
  const esp = textoEspacos(e);
  if (esp) dir.append(el("small", null, esp));

  li.append(qtd, txt, dir);

  if (e.rolagens?.length) {
    li.append(el("ul", "t20t-item-rolagens", e.rolagens.map((r) => `<li>${A.esc(r)}</li>`).join("")));
    li.classList.add("expansivel");
    li.tabIndex = 0;
    const alternar = () => li.classList.toggle("expandido");
    li.addEventListener("click", alternar);
    li.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        alternar();
      }
    });
  }

  const estado = A.estadoAtual();
  if (acoes) desenharPedidos(li, e, estado);
  if (acoes && game.user.isGM && editando && !estado.distribuido) {
    const ac = el("div", "t20t-item-acoes");
    if (e.gerador) ac.append(botao("fa-dice", "", () => A.rerrolar(e.id), { titulo: "Rerrolar este item" }));
    ac.append(botao("fa-pen", "", () => A.editarEntrada(e.id), { titulo: "Editar" }));
    if (e.categoria === "riqueza") ac.append(botao("fa-coins", "", () => A.venderRiqueza(e.id), { titulo: "Converter em moedas" }));
    ac.append(botao("fa-trash", "", () => A.remover(e.id), { classe: "perigo", titulo: "Remover do tesouro" }));
    li.append(ac);
  }
  return li;
}

/** Quem quer o item (visível para todos) e o botão "Quero este item" (jogadores). */
function desenharPedidos(li, e, estado) {
  if (e.categoria === "escolha") return;
  const pedidos = A.pedidosDe(estado, e.id);
  const podePedir = !game.user.isGM && !estado.distribuido;
  if (!pedidos.length && !podePedir) return;
  const quero = pedidos.includes(game.user.id);
  const linha = el("div", `t20t-item-pedidos${pedidos.length > 1 ? " disputado" : ""}`);
  const nomes = el("div", "t20t-pedidos-nomes");
  if (pedidos.length) {
    nomes.append(
      el(
        "span",
        "t20t-pedidos-rotulo",
        pedidos.length > 1 ? `<i class="fa-solid fa-people-arrows"></i> Disputado` : `<i class="fa-solid fa-hand"></i> Quer`
      )
    );
    for (const id of pedidos) {
      const u = game.users.get(id);
      const chip = el("span", "t20t-pedido", A.esc(id === game.user.id ? "Você" : u.name));
      chip.style.setProperty("--cor-jogador", u.color?.css ?? String(u.color ?? "#e2bd72"));
      nomes.append(chip);
    }
  } else nomes.append(el("span", "t20t-pedidos-rotulo vazio", "Ninguém pediu ainda"));
  linha.append(nomes);
  if (podePedir) {
    linha.append(
      botao(quero ? "fa-hand-back-fist" : "fa-hand", quero ? "Desistir" : "Quero este item", () => A.pedirItem(e.id, !quero), {
        classe: quero ? "ativo" : "primario",
        titulo: quero ? "Retira o seu pedido" : "Avisa a mesa que você quer este item"
      })
    );
  }
  li.append(linha);
}

/** Votos dos jogadores numa opção do "2D" (visíveis para todos) e o botão "Votar nesta" (jogadores). */
function desenharVotos(caixa, e, indice) {
  const estado = A.estadoAtual();
  const votos = A.votosDe(estado, e.id, indice);
  const podeVotar = !game.user.isGM && !estado.distribuido;
  if (!votos.length && !podeVotar && !game.user.isGM) return;
  const meu = estado.votos?.[e.id]?.[game.user.id];
  const votei = meu === indice;
  const total = Object.keys(estado.votos?.[e.id] ?? {}).filter((id) => game.users.get(id)).length;
  const lider = votos.length && votos.length === Math.max(...(e.opcoes ?? []).map((_, j) => A.votosDe(estado, e.id, j).length));
  const linha = el("div", `t20t-item-pedidos t20t-votos${lider && total > votos.length ? " lider" : ""}`);
  const nomes = el("div", "t20t-pedidos-nomes");
  if (votos.length) {
    nomes.append(el("span", "t20t-pedidos-rotulo", `<i class="fa-solid fa-check-to-slot"></i> ${votos.length} ${votos.length > 1 ? "votos" : "voto"}`));
    for (const id of votos) {
      const u = game.users.get(id);
      const chip = el("span", "t20t-pedido", A.esc(id === game.user.id ? "Você" : u.name));
      chip.style.setProperty("--cor-jogador", u.color?.css ?? String(u.color ?? "#e2bd72"));
      nomes.append(chip);
    }
  } else nomes.append(el("span", "t20t-pedidos-rotulo vazio", "Nenhum voto"));
  linha.append(nomes);
  if (podeVotar) {
    linha.append(
      botao(votei ? "fa-xmark" : "fa-check-to-slot", votei ? "Retirar voto" : "Votar nesta", () => A.pedirVoto(e.id, votei ? null : indice), {
        classe: votei ? "ativo" : "primario",
        titulo: votei ? "Retira o seu voto" : meu != null ? "Muda o seu voto para esta opção" : "Vota para o grupo ficar com esta opção"
      })
    );
  }
  caixa.append(linha);
}

const CATEGORIA_ROTULO = {
  diverso: "Item diverso",
  equipamento: "Equipamento",
  pocao: "Poção",
  superior: "Item superior",
  magico: "Item mágico",
  lendario: "Item mágico específico",
  riqueza: "Riqueza"
};

function linhaEscolha(e) {
  const li = el("li", "t20t-item t20t-escolha");
  li.dataset.id = e.id;
  li.append(el("div", "t20t-escolha-titulo", `<i class="fa-solid fa-dice-two"></i> 2D — escolha um <small>${A.esc(e.rolagens?.[0] ?? "")}</small>`));
  const grade = el("div", "t20t-escolha-opcoes");
  e.opcoes.forEach((op, i) => {
    const caixa = el("div", "t20t-opcao");
    const lista = el("ol", "t20t-lista");
    lista.append(linhaEntrada(op, { acoes: false }));
    caixa.append(lista);
    desenharVotos(caixa, e, i);
    if (game.user.isGM && !A.estadoAtual().distribuido) caixa.append(botao("fa-hand-pointer", "Escolher", () => A.escolher(e.id, i), { classe: "primario" }));
    grade.append(caixa);
  });
  li.append(grade);
  if (game.user.isGM && editando) {
    const ac = el("div", "t20t-item-acoes");
    ac.append(botao("fa-trash", "", () => A.remover(e.id), { classe: "perigo", titulo: "Remover do tesouro" }));
    li.append(ac);
  }
  return li;
}

function desenharAviso(estado) {
  const aviso = raiz.querySelector(".t20t-aviso");
  aviso.replaceChildren();
  if (estado.distribuido) aviso.append(el("div", "t20t-faixa ok", `<i class="fa-solid fa-check"></i> Tesouro distribuído`));
  else if (estado.entradas.some((e) => e.categoria === "escolha")) {
    aviso.append(el("div", "t20t-faixa", `<i class="fa-solid fa-circle-info"></i> Há itens com <strong>2D</strong>: os jogadores escolhem uma das opções.`));
  }
}

/**
 * Agrupa o log da tabela "Tesouro por ND" em blocos: "Dinheiro: d% 41 → ..." abre um bloco,
 * as linhas recuadas seguintes são o detalhe; "— Rolagem 2 de 2 —" separa as rolagens do dobro.
 */
function blocosDoLog(log = []) {
  const blocos = [];
  let rodada = null;
  for (const linha of log) {
    const sep = /^—\s*(.+?)\s*—$/.exec(linha);
    if (sep) {
      rodada = sep[1];
      continue;
    }
    const cab = /^(\S[^:]*):\s*(d%\s*\d+)\s*→\s*(.*)$/.exec(linha);
    if (cab) blocos.push({ tipo: cab[1], dado: cab[2], resultado: cab[3], linhas: [], rodada });
    else if (blocos.length) blocos.at(-1).linhas.push(linha.trim());
    else blocos.push({ tipo: "", dado: "", resultado: linha, linhas: [], rodada });
  }
  return blocos;
}

function desenharDetalhes(estado) {
  const secao = raiz.querySelector(".t20t-detalhes");
  secao.replaceChildren();
  secao.append(el("div", "t20t-detalhes-cab", `<h3>Detalhes das rolagens</h3><span>Tesouro por ND</span>`));
  const grade = el("div", "t20t-detalhes-grade");
  const blocos = blocosDoLog(estado.log);
  // o log é montado a partir das rolagens, na mesma ordem (tesouros antigos não têm "blocos")
  const rolagens = estado.blocos?.length === blocos.length ? estado.blocos : [];
  blocos.forEach((b, i) => {
    const col = el("div", "t20t-rolagem");
    const titulo = [b.rodada, b.tipo].filter(Boolean).join(" · ");
    col.append(el("div", "t20t-rolagem-cab", `${A.esc(titulo)}${b.dado ? ` · <span class="dado">${A.esc(b.dado)}</span>` : ""}`));
    col.append(el("div", "t20t-rolagem-res", A.esc(b.resultado)));
    for (const l of b.linhas) col.append(el("div", "t20t-rolagem-det", `→ ${A.esc(l)}`));
    const controles = controlesRerrolagem(estado, rolagens[i]);
    if (controles) col.append(controles);
    grade.append(col);
  });
  if (!blocos.length) grade.append(el("p", "t20t-nota", "Sem rolagens registradas."));
  secao.append(grade, el("p", "t20t-nota", "Clique em um item para ver as rolagens dele."));
}

/**
 * Rerrolar uma rolagem: o mestre escolhe o jogador (padrão: quem abriu o baú) e libera;
 * o jogador liberado vê o botão "Rerrolar"; os outros veem quem pode rerrolar.
 */
function controlesRerrolagem(estado, bloco) {
  if (!bloco || estado.distribuido || estado.fase === "fechado") return null;
  const caixa = el("div", "t20t-rerrolar");
  const liberado = estado.rerrolagens?.[bloco.id];
  const u = liberado ? game.users.get(liberado) : null;
  if (u) {
    if (u.id === game.user.id) {
      caixa.append(botao("fa-dice", "Rerrolar", () => A.pedirRerrolagem(bloco.id), { classe: "primario", titulo: "O mestre liberou: role esta rolagem de novo" }));
    } else caixa.append(el("span", "t20t-rerrolar-info", `<i class="fa-solid fa-dice"></i> ${A.esc(u.name)} pode rerrolar`));
    if (game.user.isGM) caixa.append(botao("fa-xmark", "", () => A.cancelarRerrolagem(bloco.id), { titulo: "Cancelar a liberação" }));
    return caixa;
  }
  if (!game.user.isGM) return null;

  const jogadores = game.users.filter((x) => x.active && !x.isGM);
  const opcoes = [...jogadores.map((x) => [x.id, x.name]), [game.user.id, "Você (mestre)"]];
  const sel = el("select", "t20t-rerrolar-quem");
  sel.setAttribute("aria-label", "Quem rerrola");
  const padrao = escolhaRerrolagem.get(bloco.id) ?? estado.abridor;
  for (const [id, nome] of opcoes) {
    const op = el("option", null, A.esc(nome));
    op.value = id;
    op.selected = id === padrao;
    sel.append(op);
  }
  sel.addEventListener("change", () => escolhaRerrolagem.set(bloco.id, sel.value));
  sel.addEventListener("click", (ev) => ev.stopPropagation());
  caixa.append(
    sel,
    botao("fa-unlock", "Liberar rerrolagem", () => A.liberarRerrolagem(bloco.id, sel.value), {
      titulo: "Libera só esta rolagem para ser rolada de novo pelo jogador escolhido"
    })
  );
  return caixa;
}

function desenharConversoes(estado) {
  const caixa = raiz.querySelector(".t20t-conversoes");
  caixa.replaceChildren();
  if (!game.user.isGM) return caixa.classList.add("oculto");
  const fechado = estado.distribuido;
  const temRiquezas = estado.entradas.some(ehRiqueza);
  const botoes = el("div", "t20t-conversoes-botoes");
  botoes.append(
    botao("", "T$ → TO", () => A.tpParaTO(), { desativado: fechado || estado.moedas.tp < 10, titulo: "Converte cada 10 T$ em 1 TO" }),
    botao("", "TC → T$", () => A.tcParaTP(), { desativado: fechado || estado.moedas.tc < 10, titulo: "Converte cada 10 TC em 1 T$" }),
    botao("", "Riquezas → moedas", () => A.riquezasEmMoedas(), {
      desativado: fechado || !temRiquezas,
      titulo: "Vende todas as riquezas pelo valor e soma às moedas"
    })
  );
  caixa.append(el("span", "rotulo", "Conversões"), botoes);
}

function desenharBarra(estado) {
  const barra = raiz.querySelector(".t20t-barra");
  barra.replaceChildren();
  const esq = el("div", "t20t-barra-grupo");
  const dir = el("div", "t20t-barra-grupo");
  barra.append(esq, dir);
  if (!game.user.isGM) {
    dir.append(botao("fa-window-minimize", "Minimizar", () => alternarMinimizado(true), { titulo: "Só o mestre pode fechar o tesouro" }));
    return;
  }
  const fechado = estado.distribuido;
  const pendente = estado.entradas.some((e) => e.categoria === "escolha");

  esq.append(
    botao("", "Novo sorteio", () => A.gerarEMostrar({ nd: estado.nd, tipo: estado.tipo }), {
      titulo: `Sorteia outro tesouro (ND ${estado.nd}, ${ROTULO_TESOURO[estado.tipo] ?? estado.tipo})`
    }),
    botao(editando ? "fa-check" : "", editando ? "Concluir" : "Personalizar", () => {
      editando = !editando;
      atualizar(A.estadoAtual());
    }, { desativado: fechado, classe: editando ? "ativo" : "" })
  );
  if (editando) esq.append(botao("fa-plus", "Adicionar item", () => A.adicionarEntrada(), { desativado: fechado }));
  dir.append(
    botao("", "Fechar", () => A.fecharTesouro(), { titulo: "Fecha a tela para todos" }),
    botao("", "Distribuir tesouro", () => A.abrirDistribuicao(), {
      classe: "primario",
      desativado: fechado || pendente || !temConteudo(estado),
      titulo: pendente ? "Resolva as escolhas 2D primeiro" : "Dividir entre os jogadores"
    })
  );
}

function atualizar(estado, primeira = false) {
  if (!raiz) return;
  raiz.classList.toggle("editando", editando && game.user.isGM);
  desenharHero(estado);
  desenharResumo(estado, primeira);
  desenharAviso(estado);
  desenharRiquezas(estado, primeira);
  desenharItens(estado, primeira);
  desenharDetalhes(estado);
  desenharConversoes(estado);
  desenharBarra(estado);
  // atualização depois da abertura (ex.: o mestre personalizou): sem contagem
  if (!primeira && raiz.classList.contains("revela")) {
    raiz.querySelectorAll("[data-contar]").forEach((s) => (s.textContent = (s.dataset.prefixo ?? "") + fmt(Number(s.dataset.contar))));
  }
}

/* -------------------------------------------- */
/*  API da tela                                 */
/* -------------------------------------------- */

/* -------------------------------------------- */
/*  Janelas por cima da tela                    */
/* -------------------------------------------- */

const Z_TELA = 9000; // z-index da tela (styles/main.css)
const elevadas = new Map(); // elemento → MutationObserver

/**
 * Janela aberta com o tesouro na tela (ficha de um item, diálogos): fica por cima dela.
 * O Foundry continua trazendo a janela clicada para a frente (z-index crescente); o
 * observador só soma a altura da tela, mantendo a ordem entre as janelas.
 */
export function elevarJanela(elemento) {
  if (!raiz || minimizado || !(elemento instanceof HTMLElement) || elevadas.has(elemento)) return;
  const ajustar = () => {
    const z = Number(elemento.style.zIndex) || 0;
    if (z <= Z_TELA) elemento.style.zIndex = String(Z_TELA + z + 1);
  };
  ajustar();
  const obs = new MutationObserver(ajustar);
  obs.observe(elemento, { attributes: true, attributeFilter: ["style"] });
  elevadas.set(elemento, obs);
}

/** A tela saiu: as janelas voltam à altura normal. */
function baixarJanelas() {
  for (const [elemento, obs] of elevadas) {
    obs.disconnect();
    const z = Number(elemento.style.zIndex) || 0;
    if (elemento.isConnected && z > Z_TELA) elemento.style.zIndex = String(z - Z_TELA - 1);
  }
  elevadas.clear();
}

function destruir() {
  baixarJanelas();
  limparTemporizadores();
  if (raiz?._pular) document.removeEventListener("keydown", raiz._pular);
  raiz?.remove();
  raiz = null;
  idMostrado = null;
}

function fecharLocal() {
  baixarJanelas();
  fechadoLocal = idMostrado;
  if (!raiz) return;
  limparTemporizadores();
  const r = raiz;
  if (r._pular) document.removeEventListener("keydown", r._pular);
  raiz = null;
  idMostrado = null;
  r.classList.add("saindo");
  setTimeout(() => r.remove(), 450);
}

/** Desenha (ou atualiza) a tela a partir do estado. */
export function renderizar(estado) {
  if (!estado?.id || !estado.aberto) {
    if (raiz) {
      fechadoLocal = null;
      fecharLocal();
      fechadoLocal = null;
    }
    return;
  }
  if (fechadoLocal === estado.id) return;
  const novo = !raiz || idMostrado !== estado.id;
  if (novo) {
    destruir();
    vistos.clear();
    escolhaRerrolagem.clear();
    editando = false;
    minimizado = false;
    construir(estado);
    idMostrado = estado.id;
  }
  if (estado.fase === "fechado") {
    atualizarIntro(estado);
    return void atualizarPilula(estado);
  }
  // o jogador sorteado abriu o baú: abre para todos, a partir do baú que já estava na tela
  if (!novo && raiz.classList.contains("fechado")) {
    limparTemporizadores();
    raiz.classList.remove("aguardando", "abrindo");
    atualizarIntro(estado);
    atualizar(estado, true);
    atualizarPilula(estado, { novidade: true });
    return void iniciarAbertura(estado, { jaChegou: true });
  }
  atualizar(estado, novo);
  atualizarPilula(estado, { novidade: !novo && Boolean(estado.distribuido) });
}

/** Reabre localmente (jogador que fechou). */
export function mostrarDeNovo() {
  fechadoLocal = null;
  if (raiz) return alternarMinimizado(false);
  renderizar(A.estadoAtual());
}
