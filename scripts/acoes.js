/**
 * Ações do mestre sobre o tesouro aberto.
 * O tesouro fica numa configuração do mundo ("estado"); ao salvar, o onChange
 * redesenha a tela em todos os clientes — mestre e jogadores veem a mesma coisa.
 */
import {
  MODULE_ID,
  ROTULO_TESOURO,
  carregarTabelas,
  converterRiquezas,
  converterTCemTP,
  converterTPemTO,
  gerarTesouro,
  logDosBlocos,
  ndParaNumero,
  numeroParaND,
  regenerar,
  rolarBloco,
  somarTibares,
  tabelas
} from "./gerador.js";

import { aplicarAprimoramentos, dadosDaPocao, uuidDaPocao } from "./prontos.js";

const DialogV2 = () => foundry.applications.api.DialogV2;

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const estadoAtual = () => game.settings.get(MODULE_ID, "estado") ?? {};

async function salvar(estado) {
  try {
    await anexarUuids(estado);
  } catch (err) {
    console.warn(`${MODULE_ID} | não foi possível localizar os itens nos compêndios`, err);
  }
  await game.settings.set(MODULE_ID, "estado", estado);
}

/* Alterações em fila: pedidos de vários jogadores ao mesmo tempo não se sobrescrevem. */
let fila = Promise.resolve();

/** Aplica uma alteração ao estado e sincroniza com todos. */
export function alterar(fn) {
  if (!game.user.isGM) return Promise.resolve();
  const p = fila.then(async () => {
    const estado = foundry.utils.deepClone(estadoAtual());
    if (!estado?.id) return;
    const r = await fn(estado);
    if (r === false) return;
    await salvar(estado);
    return r;
  });
  fila = p.catch((err) => console.error(`${MODULE_ID} |`, err));
  return p;
}

/* -------------------------------------------- */
/*  Jogadores → mestre (socket)                 */
/* -------------------------------------------- */

export const SOCKET = `module.${MODULE_ID}`;

/** Envia um pedido ao mestre (ou executa direto, se quem pede é o mestre). */
function pedirAoMestre(acao, dados) {
  const msg = { acao, ...dados, userId: game.user.id };
  if (game.user.isGM) {
    processar(msg);
    return true;
  }
  if (!game.users.activeGM) {
    ui.notifications.warn("É preciso que o mestre esteja conectado.");
    return false;
  }
  game.socket.emit(SOCKET, msg);
  return true;
}

/** Recebe os pedidos dos jogadores (só o mestre ativo processa). */
export function receberSocket(msg) {
  if (!game.user.isGM || !game.users.activeGM?.isSelf) return;
  processar(msg);
}

function processar({ acao, id, userId, entrada, quer, bloco, opcao }) {
  if (!id || estadoAtual()?.id !== id) return;
  if (acao === "abrir") return abrirBau(userId);
  if (acao === "pedido") return alternarPedido(entrada, userId, Boolean(quer));
  if (acao === "rerrolar") return rerrolarBloco(bloco, userId);
  if (acao === "voto") return votarOpcao(entrada, userId, opcao);
}

/** O jogador sorteado clicou no baú. */
export const pedirAbertura = () => pedirAoMestre("abrir", { id: estadoAtual().id });

/** O jogador liberado pelo mestre rerrola uma rolagem da tabela. */
export const pedirRerrolagem = (bloco) => pedirAoMestre("rerrolar", { id: estadoAtual().id, bloco });

/** O jogador indica que quer (ou desiste de) um item. */
export const pedirItem = (entrada, quer) => pedirAoMestre("pedido", { id: estadoAtual().id, entrada, quer });

/** O jogador vota numa das opções de um "2D" (opcao null retira o voto). */
export const pedirVoto = (entrada, opcao) => pedirAoMestre("voto", { id: estadoAtual().id, entrada, opcao });

/* -------------------------------------------- */
/*  Gerar                                       */
/* -------------------------------------------- */

export async function gerarEMostrar({ nd, tipo }) {
  if (!game.user.isGM) return ui.notifications.warn("Apenas o mestre pode gerar tesouros.");
  await carregarTabelas();
  await game.settings.set(MODULE_ID, "ultimoND", nd);
  if (tipo === "nenhum") {
    ui.notifications.info(`Tesouro "Nenhum": a criatura não traz tesouro (ND ${nd}).`);
    return null;
  }
  gerarTesouro({ nd, tipo }); // valida o ND antes de mostrar o baú
  const abridor = sortearAbridor();
  const estado = {
    id: foundry.utils.randomID(),
    aberto: true,
    fase: "fechado",
    nd,
    tipo,
    abridor: abridor.id,
    abridorNome: abridor.name,
    moedas: { tc: 0, tp: 0, to: 0 },
    entradas: [],
    log: [],
    pedidos: {},
    votos: {},
    distribuido: false
  };
  await salvar(estado);
  return estado;
}

/** Sorteia, entre os jogadores conectados, quem abre o baú (sem jogadores, o mestre). */
function sortearAbridor(excluir = null) {
  const jogadores = game.users.filter((u) => u.active && !u.isGM);
  const outros = jogadores.filter((u) => u.id !== excluir);
  const lista = outros.length ? outros : jogadores;
  if (!lista.length) return game.user;
  return lista[Math.floor(Math.random() * lista.length)];
}

/** Abre o baú: rola o tesouro em nome de quem abriu. */
export const abrirBau = (userId = game.user.id) =>
  alterar(async (e) => {
    if (e.fase !== "fechado") return false;
    const u = game.users.get(userId);
    if (!u || (!u.isGM && userId !== e.abridor)) return false;
    await carregarTabelas();
    const g = gerarTesouro({ nd: e.nd, tipo: e.tipo });
    Object.assign(e, { fase: "aberto", abertoPor: u.name, moedas: g.moedas, entradas: g.entradas, blocos: g.blocos, log: g.log, pedidos: {}, votos: {}, rerrolagens: {} });
  });

/** Sorteia outro jogador para abrir o baú (ex.: o sorteado saiu). */
export const resortearAbridor = () =>
  alterar((e) => {
    if (e.fase !== "fechado") return false;
    const u = sortearAbridor(e.abridor);
    e.abridor = u.id;
    e.abridorNome = u.name;
  });

/* -------------------------------------------- */
/*  Rerrolar uma rolagem da tabela              */
/* -------------------------------------------- */

/**
 * Tira um valor (em TC) das moedas do tesouro. Funciona mesmo se o mestre já converteu moedas
 * (T$ → TO, TC → T$, riquezas → moedas): o que sobra mantém o máximo possível de TO, depois
 * de T$; o troco fica em T$ e TC.
 */
function tirarValor(moedas, valorTC) {
  const resto = Math.max(0, emTC(moedas) - valorTC);
  const to = Math.min(Math.floor(Number(moedas.to) || 0), Math.floor(resto / 100));
  const r1 = resto - to * 100;
  const tp = Math.floor(r1 / 10);
  Object.assign(moedas, { to, tp, tc: r1 - tp * 10 });
}

/** Mestre: libera uma rolagem (Dinheiro ou Itens) para um jogador rolar de novo. */
export const liberarRerrolagem = (blocoId, userId) =>
  alterar((e) => {
    if (e.distribuido || e.fase === "fechado" || !e.blocos?.some((b) => b.id === blocoId) || !game.users.get(userId)) return false;
    e.rerrolagens ??= {};
    e.rerrolagens[blocoId] = userId;
  });

export const cancelarRerrolagem = (blocoId) =>
  alterar((e) => {
    if (!e.rerrolagens?.[blocoId]) return false;
    delete e.rerrolagens[blocoId];
  });

/**
 * Rola de novo só uma rolagem da tabela: tira as moedas e as entradas que ela tinha gerado
 * e põe as da nova rolagem. A liberação vale uma vez.
 */
export const rerrolarBloco = (blocoId, userId) =>
  alterar(async (e) => {
    const i = e.blocos?.findIndex((b) => b.id === blocoId) ?? -1;
    if (i < 0 || e.distribuido || e.fase === "fechado") return false;
    const u = game.users.get(userId);
    if (!u || e.rerrolagens?.[blocoId] !== userId) return false;
    await carregarTabelas();
    const antigo = e.blocos[i];

    // desfaz a rolagem antiga: as moedas que ela deu e as riquezas dela que viraram moeda
    tirarValor(e.moedas, emTC(antigo.moedas ?? {}) + Math.round((antigo.convertido ?? 0) * 10));
    const posicao = e.entradas.findIndex((x) => x.bloco === blocoId);
    for (const x of e.entradas) if (x.bloco === blocoId) delete e.pedidos?.[x.id], delete e.votos?.[x.id];
    e.entradas = e.entradas.filter((x) => x.bloco !== blocoId);

    // rola de novo, no mesmo lugar
    const novo = rolarBloco({ nd: e.nd, tipo: antigo.tipo, metade: e.tipo === "metade", rodada: antigo.rodada, id: blocoId });
    novo.log.push(`  (rerrolado por ${u.name})`);
    for (const k of ["tc", "tp", "to"]) e.moedas[k] += novo.moedas[k];
    e.entradas.splice(posicao >= 0 ? posicao : e.entradas.length, 0, ...novo.entradas);
    e.blocos[i] = { id: blocoId, tipo: novo.tipo, rodada: novo.rodada, moedas: novo.moedas, log: novo.log };
    e.log = logDosBlocos(e.blocos);
    delete e.rerrolagens[blocoId];
  });

/** Registra (ou retira) o interesse de um jogador num item. */
export const alternarPedido = (entradaId, userId, quer) =>
  alterar((e) => {
    if (e.distribuido || e.fase === "fechado" || !game.users.get(userId)) return false;
    const ent = e.entradas.find((x) => x.id === entradaId);
    if (!ent || ent.categoria === "escolha") return false;
    e.pedidos ??= {};
    const lista = new Set(e.pedidos[entradaId] ?? []);
    if (quer) lista.add(userId);
    else lista.delete(userId);
    e.pedidos[entradaId] = [...lista];
  });

/** Registra o voto de um jogador numa opção do "2D" (um voto por jogador; null retira). */
export const votarOpcao = (entradaId, userId, opcao) =>
  alterar((e) => {
    if (e.distribuido || e.fase === "fechado" || !game.users.get(userId)) return false;
    const ent = e.entradas.find((x) => x.id === entradaId);
    if (ent?.categoria !== "escolha") return false;
    e.votos ??= {};
    const votos = { ...(e.votos[entradaId] ?? {}) };
    if (Number.isInteger(opcao) && ent.opcoes?.[opcao]) votos[userId] = opcao;
    else delete votos[userId];
    e.votos[entradaId] = votos;
  });

/** Jogadores (ativos ou não) que votaram numa opção de um "2D". */
export const votosDe = (estado, entradaId, opcao) =>
  Object.entries(estado.votos?.[entradaId] ?? {})
    .filter(([id, i]) => i === opcao && game.users.get(id))
    .map(([id]) => id);

/** Jogadores (ativos ou não) que pediram um item. */
export const pedidosDe = (estado, entradaId) => (estado.pedidos?.[entradaId] ?? []).filter((id) => game.users.get(id));

/* -------------------------------------------- */
/*  Descrição dos itens                         */
/* -------------------------------------------- */

/** Liga cada item ao documento do compêndio (ou do mundo) com o mesmo nome. */
async function anexarUuids(estado) {
  const todas = (estado.entradas ?? []).flatMap((e) => (e.categoria === "escolha" ? e.opcoes ?? [] : [e]));
  // específicos sem preço também são revistos: tesouros já abertos antes de o preço vir do compêndio
  const pendentes = todas.filter((e) => e.categoria !== "riqueza" && (e.uuidDe !== (e.base ?? e.nome) || (precoDaFicha(e) && e.valor == null)));
  if (!pendentes.length) return;
  const idx = await indice();
  for (const e of pendentes) {
    e.uuidDe = e.base ?? e.nome;
    const achado = idx.get(normalizar(e.uuidDe));
    e.uuid = e.categoria === "pocao" ? uuidDaPocao(e, idx) : achado?.uuid ?? null;
    definirValor(e, achado?.preco ?? null);
  }
}

/** Custo das melhorias de um item superior, pelo número de melhorias (Tormenta20). */
export const CUSTO_MELHORIAS = { 1: 300, 2: 3000, 3: 9000, 4: 18000 };

/** Custo dos encantos de um item mágico, pelo número de encantos (Tormenta20). */
export const CUSTO_ENCANTOS = { 1: 18000, 2: 36000, 3: 72000 };

/** Quantos encantos (ou melhorias) o item tem; um que "conta como dois" conta como dois. */
function contarExtras(e) {
  if (e.categoria === "superior") return Number(e.gerador?.melhorias ?? e.detalhes?.length ?? 0);
  if (e.categoria !== "magico" || e.subtipo === "acessorio" || e.especifico) return 0;
  const porCategoria = { menor: 1, medio: 2, maior: 3 }[e.gerador?.categoria];
  return porCategoria ?? (e.detalhes ?? []).reduce((s, d) => s + (/inclui pré-requisito/.test(d) ? 2 : 1), 0);
}

/** Custo extra do item: melhorias (superior) ou encantos (mágico). */
export function custoExtra(e) {
  const n = contarExtras(e);
  if (!n) return 0;
  if (e.categoria === "superior") return CUSTO_MELHORIAS[Math.min(n, 4)] ?? 0;
  return CUSTO_ENCANTOS[Math.min(n, 3)] ?? 0;
}

/** Item mágico de armas/armaduras/esotéricos (com encantos), cujo preço é base + encantos. */
const comEncantos = (e) => e.categoria === "magico" && e.subtipo !== "acessorio" && !e.especifico;

/** Arma/armadura/esotérico mágico específico: as tabelas não trazem o preço, que vem da ficha. */
const especificoSemPreco = (e) => e.categoria === "magico" && e.especifico && e.subtipo !== "acessorio";

/** Itens cujo valor vem do preço da ficha no compêndio. */
const precoDaFicha = (e) => ["equipamento", "superior"].includes(e.categoria) || comEncantos(e) || especificoSemPreco(e);

/**
 * Equipamentos, itens superiores e mágicos não têm preço nas tabelas: o preço base vem da ficha do
 * item no compêndio. Superiores somam o custo das melhorias; mágicos, o dos encantos. Valor editado pelo mestre não é mexido.
 */
function definirValor(e, preco) {
  if (!precoDaFicha(e)) return;
  if (e.editado && !e.valorAuto) return;
  e.precoBase = Number.isFinite(Number(preco)) && preco != null ? Number(preco) : null;
  const extra = custoExtra(e);
  if (e.precoBase == null && !extra) return;
  e.valor = (e.precoBase ?? 0) + extra;
  e.valorAuto = true;
}

/** Abre a ficha do item (compêndio ou mundo); sem ficha, mostra o que o sorteio informa. */
export async function verItem(ent) {
  let doc = null;
  if (ent.uuid) {
    try {
      doc = await fromUuid(ent.uuid);
    } catch {
      doc = null;
    }
  }
  if (doc?.sheet) return doc.sheet.render(true);
  const linhas = [
    ent.rotulo ? `<p><strong>${esc(ent.rotulo)}</strong>${ent.ref ? ` — ${esc(ent.ref)}` : ""}</p>` : "",
    ent.detalhes?.length ? `<ul>${ent.detalhes.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>` : "",
    ent.valor != null ? `<p>Valor: T$ ${Number(ent.valor).toLocaleString("pt-BR")}</p>` : "",
    ent.espacos != null ? `<p>Espaços: ${Number(ent.espacos).toLocaleString("pt-BR")}</p>` : "",
    `<p class="hint">Não há uma ficha deste item nos compêndios.</p>`
  ].join("");
  return DialogV2().prompt({
    window: { title: nomeCompleto(ent), icon: "fa-solid fa-gem" },
    position: { width: 420 },
    content: `<div class="t20t-ver-item">${linhas}</div>`,
    ok: { label: "Fechar", icon: "fa-solid fa-check" },
    rejectClose: false
  });
}

const ND_ENCONTRO_ID = "t20-calcular-nd-encontro";

/** API do módulo "T20 — ND do Encontro", se estiver ativo. */
function apiNDEncontro() {
  const mod = game.modules.get(ND_ENCONTRO_ID);
  return mod?.active ? mod.api : null;
}

/**
 * Sugere o ND do tesouro para um combate.
 * Com o módulo "T20 — ND do Encontro" ativo, usa o ND do encontro (várias ameaças);
 * senão, o maior ND entre os inimigos (disposição hostil).
 */
export function sugerirND(combat) {
  const api = apiNDEncontro();
  if (api) return api.ndTesouro(combat);
  const hostil = CONST.TOKEN_DISPOSITIONS.HOSTILE;
  const nds = (combat?.combatants ?? [])
    .filter((c) => c.token?.disposition === hostil && !c.actor?.hasPlayerOwner)
    .map((c) => ndParaNumero(c.actor?.system?.attributes?.nd ?? c.actor?.system?.detalhes?.nd))
    .filter((n) => n != null);
  return nds.length ? numeroParaND(Math.max(...nds)) : null;
}

const DESCRICAO_TIPO = {
  nenhum: "A criatura não traz tesouro; não use a tabela.",
  metade: "Use a tabela, mas divida pela metade os resultados da coluna Dinheiro.",
  padrao: "Tesouro típico; use a tabela sem modificação.",
  dobro: "Role duas vezes em cada coluna da tabela."
};

/** Pergunta o ND e o tipo de tesouro e gera. */
export async function abrirPrompt({ ndSugerido = null, combat = null } = {}) {
  if (!game.user.isGM) return;
  const T = await carregarTabelas();
  combat ??= game.combat;
  if (!ndSugerido && combat) ndSugerido = sugerirND(combat);

  // Com o "T20 — ND do Encontro" ativo, mostra o ND calculado e seus grupos.
  const api = apiNDEncontro();
  const quadroEncontro = api && combat ? (api.htmlResumo?.(combat) ?? "") : "";
  let dica = "";
  if (quadroEncontro) dica = `<p class="hint">O ND do tesouro foi preenchido com o ND do encontro (máx. 20).</p>`;
  else if (ndSugerido && api) dica = `<p class="hint">Sugestão: ND do encontro (ND ${ndSugerido}).</p>`;
  else if (ndSugerido)
    dica = `<p class="hint">Sugestão: maior ND entre os inimigos do combate (ND ${ndSugerido}). Ative o módulo "T20 — ND do Encontro" para calcular o ND com vários inimigos.</p>`;
  const padraoND = ndSugerido ?? game.settings.get(MODULE_ID, "ultimoND") ?? "1";

  const opcoesND = T.ordemND.map((nd) => `<option value="${nd}" ${nd === padraoND ? "selected" : ""}>ND ${nd}</option>`).join("");
  const tipos = Object.entries(ROTULO_TESOURO)
    .map(
      ([valor, rotulo]) => `
      <label class="t20t-tipo">
        <input type="radio" name="tipo" value="${valor}" ${valor === "padrao" ? "checked" : ""}>
        <span class="t20t-tipo-cartao">
          <strong>${rotulo}</strong>
          <small>${DESCRICAO_TIPO[valor]}</small>
        </span>
      </label>`
    )
    .join("");

  const content = `
    <div class="t20t-prompt">
      ${quadroEncontro}
      <div class="form-group">
        <label>Nível de desafio do encontro</label>
        <select name="nd">${opcoesND}</select>
      </div>
      ${dica}
      <p class="t20t-rotulo">Tesouro</p>
      <div class="t20t-tipos">${tipos}</div>
    </div>`;

  const r = await DialogV2().wait({
    window: { title: "Gerar tesouro", icon: "fa-solid fa-gem" },
    position: { width: 520 },
    content,
    rejectClose: false,
    buttons: [
      {
        action: "gerar",
        label: "Abrir o baú",
        icon: "fa-solid fa-box-open",
        default: true,
        callback: (event, button) => ({
          nd: button.form.elements.nd.value,
          tipo: button.form.querySelector("input[name=tipo]:checked")?.value ?? "padrao"
        })
      },
      { action: "cancelar", label: "Agora não", icon: "fa-solid fa-xmark" }
    ]
  });
  if (r && typeof r === "object") return gerarEMostrar(r);
  return null;
}

/* -------------------------------------------- */
/*  Personalização                              */
/* -------------------------------------------- */

export const remover = (id) => alterar((e) => void (e.entradas = e.entradas.filter((x) => x.id !== id)));

export const rerrolar = (id) =>
  alterar(async (e) => {
    await carregarTabelas();
    const i = e.entradas.findIndex((x) => x.id === id);
    const nova = i >= 0 ? regenerar(e.entradas[i]) : null;
    if (!nova) return false;
    nova.rolagens.unshift("(rerrolado pelo mestre)");
    e.entradas[i] = nova;
  });

/** "2D": fica com uma das duas opções. */
export const escolher = (id, indice) =>
  alterar((e) => {
    const i = e.entradas.findIndex((x) => x.id === id);
    const ent = e.entradas[i];
    if (!ent?.opcoes?.[indice]) return false;
    const escolhida = ent.opcoes[indice];
    escolhida.rolagens.unshift(...ent.rolagens, "Escolhido entre as opções do 2D");
    e.entradas[i] = escolhida;
    delete e.votos?.[id];
  });

export const venderRiqueza = (id) => alterar((e) => void converterRiquezas(e, id));
export const riquezasEmMoedas = () =>
  alterar((e) => {
    if (!e.entradas.some((x) => x.categoria === "riqueza")) return false;
    converterRiquezas(e);
  });
export const tpParaTO = () => alterar((e) => (converterTPemTO(e) > 0 ? undefined : false));
export const tcParaTP = () => alterar((e) => (converterTCemTP(e) > 0 ? undefined : false));
export const definirMoeda = (chave, valor) =>
  alterar((e) => void (e.moedas[chave] = Math.max(0, Math.floor(Number(valor) || 0))));

export async function fecharTesouro() {
  await alterar((e) => void (e.aberto = false));
}

export async function reabrir() {
  await alterar((e) => void (e.aberto = true));
}

const CATEGORIAS = {
  diverso: "Item diverso",
  equipamento: "Equipamento",
  pocao: "Poção",
  superior: "Superior",
  magico: "Mágico",
  riqueza: "Riqueza"
};

function formularioItem(ent = {}) {
  const cats = Object.entries(CATEGORIAS)
    .map(([v, r]) => `<option value="${v}" ${v === (ent.categoria ?? "diverso") ? "selected" : ""}>${r}</option>`)
    .join("");
  return `
    <div class="t20t-form">
      <div class="form-group"><label>Categoria</label><select name="categoria">${cats}</select></div>
      <div class="form-group"><label>Nome</label><input type="text" name="nome" value="${esc(ent.nome)}" required></div>
      <div class="form-group"><label>Descrição curta</label><input type="text" name="rotulo" value="${esc(ent.rotulo)}" placeholder="Ex.: Arma mágica · médio"></div>
      <div class="form-group"><label>Melhorias / encantos</label><input type="text" name="detalhes" value="${esc((ent.detalhes ?? []).join(", "))}" placeholder="Separados por vírgula"></div>
      <div class="form-group"><label>Valor (T$)</label><input type="number" name="valor" min="0" step="0.5" value="${ent.valor ?? ""}"></div>
      <div class="form-group"><label>Espaços</label><input type="number" name="espacos" min="0" step="0.5" value="${ent.espacos ?? ""}"></div>
      <div class="form-group"><label>Quantidade</label><input type="number" name="quantidade" min="1" step="1" value="${ent.quantidade ?? 1}"></div>
    </div>`;
}

function lerFormularioItem(form) {
  const v = (n) => form.elements[n]?.value?.trim() ?? "";
  const num = (n) => (v(n) === "" ? null : Number(v(n)));
  return {
    categoria: v("categoria"),
    nome: v("nome"),
    rotulo: v("rotulo") || CATEGORIAS[v("categoria")],
    detalhes: v("detalhes")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    valor: num("valor"),
    espacos: num("espacos"),
    quantidade: Math.max(1, num("quantidade") ?? 1)
  };
}

async function dialogoItem(titulo, ent) {
  return DialogV2().wait({
    window: { title: titulo, icon: "fa-solid fa-pen" },
    position: { width: 460 },
    content: formularioItem(ent),
    rejectClose: false,
    buttons: [
      { action: "ok", label: "Salvar", icon: "fa-solid fa-check", default: true, callback: (ev, b) => lerFormularioItem(b.form) },
      { action: "cancelar", label: "Cancelar" }
    ]
  });
}

export async function editarEntrada(id) {
  const ent = estadoAtual().entradas?.find((x) => x.id === id);
  if (!ent) return;
  const dados = await dialogoItem("Editar item", ent);
  if (!dados || typeof dados !== "object" || !dados.nome) return;
  await alterar((e) => {
    const alvo = e.entradas.find((x) => x.id === id);
    if (!alvo) return false;
    const mudouNome = alvo.nome !== dados.nome;
    // valor digitado pelo mestre fica; em branco, o valor volta a ser calculado pelo compêndio
    Object.assign(alvo, dados, { editado: true, valorAuto: dados.valor == null });
    if (dados.valor == null) delete alvo.uuidDe;
    if (mudouNome) alvo.base = dados.nome;
    if (alvo.categoria !== ent.categoria) delete alvo.gerador;
  });
}

export async function adicionarEntrada() {
  const dados = await dialogoItem("Adicionar item ao tesouro", {});
  if (!dados || typeof dados !== "object" || !dados.nome) return;
  await alterar((e) => {
    e.entradas.push({
      id: foundry.utils.randomID(),
      ...dados,
      base: dados.nome,
      rolagens: ["Adicionado pelo mestre"],
      editado: true,
      valorAuto: dados.valor == null
    });
  });
}

/* -------------------------------------------- */
/*  Distribuição                                */
/* -------------------------------------------- */

const normalizar = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

let indiceItens = null;

/** Índice nome → uuid dos itens dos compêndios (sistema primeiro) e do mundo. */
async function indice() {
  if (indiceItens) return indiceItens;
  indiceItens = new Map();
  const packs = [...game.packs]
    .filter((p) => p.documentName === "Item")
    .sort((a, b) => (b.metadata.packageType === "system") - (a.metadata.packageType === "system"));
  for (const p of packs) {
    try {
      for (const e of await p.getIndex({ fields: ["system.preco"] })) {
        const k = normalizar(e.name);
        if (!indiceItens.has(k)) indiceItens.set(k, { uuid: e.uuid ?? `Compendium.${p.collection}.${e._id}`, preco: e.system?.preco ?? null, tipo: e.type });
      }
    } catch (err) {
      console.warn(`${MODULE_ID} | não foi possível ler o compêndio ${p.collection}`, err);
    }
  }
  for (const it of game.items) {
    const k = normalizar(it.name);
    if (!indiceItens.has(k)) indiceItens.set(k, { uuid: it.uuid, preco: it.system?.preco ?? null, tipo: it.type });
  }
  return indiceItens;
}

function tipoValido(preferido) {
  const tipos = game.documentTypes?.Item ?? Object.keys(CONFIG.Item.dataModels ?? {});
  if (tipos.includes(preferido)) return preferido;
  return tipos.find((t) => t !== "base") ?? "base";
}

/** Avisos de itens que não puderam ser montados por completo (mostrados ao fim da distribuição). */
const avisosItens = [];

export const nomeCompleto = (ent) => (ent.detalhes?.length ? `${ent.nome} (${ent.detalhes.join(", ")})` : ent.nome);

async function dadosDoItem(ent, estado, ator = null) {
  let nome = nomeCompleto(ent);
  const descricao = [
    `<p><strong>${esc(ent.rotulo ?? "")}</strong>${ent.ref ? ` — ${esc(ent.ref)}` : ""}</p>`,
    ent.detalhes?.length ? `<ul>${ent.detalhes.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>` : "",
    ent.categoria === "riqueza" && ent.espacos == null ? "<p>Não pode ser carregado como um item comum.</p>" : "",
    `<p><em>Tesouro de ND ${esc(estado.nd)} (${esc(ROTULO_TESOURO[estado.tipo] ?? estado.tipo)}).</em></p>`
  ].join("");

  let dados = null;
  // poção: a do compêndio do sistema (ou feita da magia), com efeito e rolagens
  if (ent.categoria === "pocao") {
    try {
      dados = await dadosDaPocao(ent, await indice());
    } catch (err) {
      console.warn(`${MODULE_ID} | não foi possível montar a poção ${ent.nome}`, err);
      dados = null;
    }
    if (dados) {
      foundry.utils.setProperty(dados, `flags.${MODULE_ID}.tesouro`, estado.id);
      return dados;
    }
  }
  if (ent.categoria !== "riqueza") {
    const uuid = (await indice()).get(normalizar(ent.base ?? ent.nome))?.uuid;
    const doc = uuid ? await fromUuid(uuid) : null;
    if (doc) {
      dados = doc.toObject();
      delete dados._id;
      // melhorias, encantos e material especial com os efeitos de verdade
      let precoPronto = false;
      if (["superior", "magico"].includes(ent.categoria) && !ent.especifico && ent.subtipo !== "acessorio") {
        dados._id = foundry.utils.randomID();
        try {
          const r = await aplicarAprimoramentos(dados, ent, ator);
          if (r) dados = r.dados;
          if (r?.precoPronto) precoPronto = true;
          if (r?.nomes.length) {
            nome = `${ent.nome} (${[...r.nomes, ...r.faltando].join(", ")})`;
          }
          if (r?.faltando.length) avisosItens.push(`${ent.nome}: aplique à mão ${r.faltando.join(", ")} (sem definição no módulo).`);
        } catch (err) {
          console.warn(`${MODULE_ID} | não foi possível aplicar melhorias/encantos em ${ent.nome}`, err);
        }
      }
      dados.name = nome;
      if (ent.detalhes?.length || ent.editado) {
        const antiga = foundry.utils.getProperty(dados, "system.description.value") ?? "";
        foundry.utils.setProperty(dados, "system.description.value", descricao + antiga);
      }
      if (ent.quantidade > 1) foundry.utils.setProperty(dados, "system.qtd", ent.quantidade);
      // item superior/mágico: o preço na ficha inclui as melhorias ou os encantos
      if (!precoPronto && (ent.categoria === "superior" || comEncantos(ent)) && ent.valor != null) foundry.utils.setProperty(dados, "system.preco", ent.valor);
    }
  }
  if (!dados) {
    dados = {
      name: nome,
      type: tipoValido(ent.categoria === "pocao" ? "consumivel" : "tesouro"),
      img: "icons/svg/item-bag.svg",
      system: {
        description: { value: descricao },
        preco: ent.valor ?? 0,
        espacos: ent.espacos ?? 0,
        qtd: ent.quantidade ?? 1
      }
    };
  }
  foundry.utils.setProperty(dados, `flags.${MODULE_ID}.tesouro`, estado.id);
  return dados;
}

/** Personagens que podem receber tesouro. */
function candidatos() {
  const pjs = game.actors.filter((a) => a.hasPlayerOwner && a.type === "character");
  return pjs.length ? pjs : game.actors.filter((a) => a.hasPlayerOwner);
}

const textoMoedas = (m) =>
  [m.to && `${m.to.toLocaleString("pt-BR")} TO`, m.tp && `${m.tp.toLocaleString("pt-BR")} T$`, m.tc && `${m.tc.toLocaleString("pt-BR")} TC`]
    .filter(Boolean)
    .join(", ") || "—";

export async function abrirDistribuicao() {
  if (!game.user.isGM) return;
  const estado = foundry.utils.deepClone(estadoAtual());
  if (!estado?.id) return;
  if (estado.distribuido) return ui.notifications.info("Este tesouro já foi distribuído.");
  if (estado.fase === "fechado") return ui.notifications.warn("O baú ainda não foi aberto.");
  if (estado.entradas.some((e) => e.categoria === "escolha")) {
    return ui.notifications.warn("Escolha uma das opções dos itens marcados com 2D antes de distribuir.");
  }
  const atores = candidatos();
  if (!atores.length) return ui.notifications.warn("Nenhum personagem de jogador encontrado para receber o tesouro.");

  const opcoesAtores = (sel, { disputa = null } = {}) => {
    const primeiro = disputa
      ? `<option value="?" selected disabled>— Escolha quem fica —</option>`
      : `<option value="">— Não entregar —</option>`;
    // na disputa, os personagens de quem pediu vêm primeiro
    const ordem = disputa ? [...atores.filter((a) => disputa.has(a.id)), ...atores.filter((a) => !disputa.has(a.id))] : atores;
    return primeiro + (disputa ? `<option value="">— Não entregar —</option>` : "") +
      ordem.map((a) => `<option value="${a.id}" ${a.id === sel ? "selected" : ""}>${esc(a.name)}${disputa?.has(a.id) ? " ★" : ""}</option>`).join("");
  };

  /** Personagem de um usuário entre os candidatos (o atribuído a ele ou o primeiro de que é dono). */
  const personagemDe = (userId) => {
    const u = game.users.get(userId);
    if (!u) return null;
    if (u.character && atores.includes(u.character)) return u.character;
    return atores.find((a) => a.testUserPermission(u, "OWNER")) ?? null;
  };

  const temMoedas = estado.moedas.tc || estado.moedas.tp || estado.moedas.to;
  const linhasItens = estado.entradas
    .map((e, i) => {
      const q = e.quantidade > 1 ? ` ×${e.quantidade}` : "";
      const pedidos = pedidosDe(estado, e.id);
      const nomes = pedidos.map((id) => esc(game.users.get(id)?.name)).join(", ");
      if (pedidos.length > 1) {
        const disputa = new Set(pedidos.map(personagemDe).filter(Boolean).map((a) => a.id));
        return `<tr class="disputado"><td>${esc(nomeCompleto(e))}${q}<small><i class="fa-solid fa-people-arrows"></i> Disputado: ${nomes}</small></td>
          <td><select name="item-${e.id}" data-disputado>${opcoesAtores(null, { disputa })}</select></td></tr>`;
      }
      const dono = pedidos.length ? personagemDe(pedidos[0]) : null;
      const padrao = dono?.id ?? atores[i % atores.length].id;
      const nota = pedidos.length ? `<small><i class="fa-solid fa-hand"></i> Pedido por ${nomes}${dono ? "" : " (sem personagem)"}</small>` : "";
      return `<tr${pedidos.length ? ` class="pedido"` : ""}><td>${esc(nomeCompleto(e))}${q}${nota}</td><td><select name="item-${e.id}">${opcoesAtores(padrao)}</select></td></tr>`;
    })
    .join("");

  const content = `
    <div class="t20t-dist">
      ${
        temMoedas
          ? `<p><strong>Moedas:</strong> ${textoMoedas(estado.moedas)} — divididas igualmente entre:</p>
             <div class="t20t-dist-atores">${atores
               .map((a) => `<label><input type="checkbox" name="moeda-${a.id}" checked> ${esc(a.name)}</label>`)
               .join("")}</div>`
          : ""
      }
      ${linhasItens ? `<table class="t20t-dist-itens"><thead><tr><th>Item</th><th>Para</th></tr></thead><tbody>${linhasItens}</tbody></table>` : ""}
      ${linhasItens.includes("data-disputado") ? `<p class="hint t20t-dist-aviso"><i class="fa-solid fa-people-arrows"></i> Escolha quem fica com cada item disputado para distribuir.</p>` : ""}
    </div>`;

  // "Distribuir" só libera depois de escolher o dono de cada item disputado
  const aoRenderizar = (ev, x) => {
    const raizDialogo = x?.element ?? x?.[0] ?? x;
    if (!(raizDialogo instanceof HTMLElement)) return;
    const ok = raizDialogo.querySelector('[data-action="ok"]');
    const selects = [...raizDialogo.querySelectorAll("select[data-disputado]")];
    if (!ok || !selects.length) return;
    const conferir = () => (ok.disabled = selects.some((s) => s.value === "?"));
    selects.forEach((s) => s.addEventListener("change", conferir));
    conferir();
  };

  const r = await DialogV2().wait({
    window: { title: "Distribuir tesouro", icon: "fa-solid fa-people-group" },
    position: { width: 560 },
    content,
    rejectClose: false,
    render: aoRenderizar,
    buttons: [
      {
        action: "ok",
        label: "Distribuir",
        icon: "fa-solid fa-hand-holding-dollar",
        default: true,
        callback: (ev, b) => ({
          moedas: atores.filter((a) => b.form.elements[`moeda-${a.id}`]?.checked).map((a) => a.id),
          itens: Object.fromEntries(
            estado.entradas.map((e) => {
              const v = b.form.elements[`item-${e.id}`]?.value || "";
              return [e.id, v === "?" ? "" : v];
            })
          )
        })
      },
      { action: "cancelar", label: "Cancelar" }
    ]
  });
  if (!r || typeof r !== "object") return;

  // Moedas: confirma a divisão (igual por padrão; o mestre pode ajustar)
  let divisao = {};
  if (temMoedas && r.moedas.length) {
    divisao = await confirmarDivisao(estado.moedas, r.moedas.map((id) => game.actors.get(id)).filter(Boolean));
    if (!divisao) return;
  }
  return executarDistribuicao(estado, { ...r, divisao });
}

/** Valor das moedas em TC (1 TO = 10 T$ = 100 TC). */
const emTC = (m) => Math.round((Number(m.to) || 0) * 100 + (Number(m.tp) || 0) * 10 + (Number(m.tc) || 0));
const fmtTS = (tc) => (tc / 10).toLocaleString("pt-BR", { maximumFractionDigits: 1 });

/**
 * Modal de confirmação da divisão das moedas: começa dividido igualmente entre os personagens
 * escolhidos; o mestre pode mudar as quantidades de cada um. Só confirma quando a soma bate com o total.
 * @returns {Promise<Object<string,{to:number,tp:number,tc:number}>|null>} actorId → moedas (null: cancelado)
 */
async function confirmarDivisao(moedas, atores) {
  if (!atores.length) return {};
  const total = emTC(moedas);
  // divisão igual em números inteiros (soma sempre igual ao total); o que não divide desce
  // para a moeda menor, e os TC que sobram vão um para cada, a partir do primeiro
  const igual = () => {
    const n = atores.length;
    let to = Math.floor(Number(moedas.to) || 0);
    let tp = Math.floor((total - to * 100) / 10);
    let tc = total - to * 100 - tp * 10;
    const cto = Math.floor(to / n);
    tp += (to - cto * n) * 10;
    const ctp = Math.floor(tp / n);
    tc += (tp - ctp * n) * 10;
    const ctc = Math.floor(tc / n);
    const sobra = tc - ctc * n;
    return atores.map((a, i) => ({ to: cto, tp: ctp, tc: ctc + (i < sobra ? 1 : 0) }));
  };
  const COLUNAS = [
    ["to", "TO"],
    ["tp", "T$"],
    ["tc", "TC"]
  ];
  const linhas = igual()
    .map(
      (m, i) => `<tr data-ator="${atores[i].id}">
        <td class="t20t-div-nome">${esc(atores[i].name)}</td>
        ${COLUNAS.map(([k, r]) => `<td><input type="number" min="0" step="1" name="${k}-${atores[i].id}" value="${m[k]}" aria-label="${r} de ${esc(atores[i].name)}"></td>`).join("")}
        <td class="t20t-div-valor"></td>
      </tr>`
    )
    .join("");
  const content = `
    <div class="t20t-divisao">
      <p>Total a dividir: <strong>${textoMoedas(moedas)}</strong> (T$ ${fmtTS(total)}).
        Por padrão, dividido igualmente; ajuste se o grupo combinar outra divisão.</p>
      <table class="t20t-div-tabela">
        <thead><tr><th>Personagem</th>${COLUNAS.map(([, r]) => `<th>${r}</th>`).join("")}<th>Valor</th></tr></thead>
        <tbody>${linhas}</tbody>
      </table>
      <div class="t20t-div-rodape">
        <button type="button" class="t20t-div-igual"><i class="fa-solid fa-scale-balanced"></i> Dividir igualmente</button>
        <span class="t20t-div-status"></span>
      </div>
    </div>`;

  const ler = (root) =>
    Object.fromEntries(
      atores.map((a) => [
        a.id,
        Object.fromEntries(COLUNAS.map(([k]) => [k, Math.max(0, Math.floor(Number(root.querySelector(`[name="${k}-${a.id}"]`)?.value) || 0))]))
      ])
    );

  const aoRenderizar = (ev, x) => {
    const root = x?.element ?? x?.[0] ?? x;
    if (!(root instanceof HTMLElement)) return;
    const ok = root.querySelector('[data-action="ok"]');
    const status = root.querySelector(".t20t-div-status");
    const conferir = () => {
      const div = ler(root);
      let soma = 0;
      for (const a of atores) {
        const v = emTC(div[a.id]);
        soma += v;
        const celula = root.querySelector(`tr[data-ator="${a.id}"] .t20t-div-valor`);
        if (celula) celula.textContent = `T$ ${fmtTS(v)}`;
      }
      const resto = total - soma;
      status.classList.toggle("ok", resto === 0);
      status.classList.toggle("erro", resto !== 0);
      status.innerHTML =
        resto === 0
          ? `<i class="fa-solid fa-check"></i> Divisão fecha com o total`
          : resto > 0
            ? `<i class="fa-solid fa-triangle-exclamation"></i> Faltam T$ ${fmtTS(resto)} para distribuir`
            : `<i class="fa-solid fa-triangle-exclamation"></i> Passou T$ ${fmtTS(-resto)} do total`;
      if (ok) ok.disabled = resto !== 0;
    };
    root.querySelectorAll(".t20t-div-tabela input").forEach((inp) => inp.addEventListener("input", conferir));
    root.querySelector(".t20t-div-igual")?.addEventListener("click", () => {
      igual().forEach((m, i) => COLUNAS.forEach(([k]) => (root.querySelector(`[name="${k}-${atores[i].id}"]`).value = m[k])));
      conferir();
    });
    conferir();
  };

  const r = await DialogV2().wait({
    window: { title: "Confirmar divisão das moedas", icon: "fa-solid fa-coins" },
    position: { width: 560 },
    content,
    rejectClose: false,
    render: aoRenderizar,
    buttons: [
      {
        action: "ok",
        label: "Confirmar divisão",
        icon: "fa-solid fa-check",
        default: true,
        callback: (ev, b) => ler(b.form)
      },
      { action: "cancelar", label: "Cancelar", icon: "fa-solid fa-xmark" }
    ]
  });
  if (!r || typeof r !== "object") return null;
  const soma = Object.values(r).reduce((s, m) => s + emTC(m), 0);
  if (soma !== total) {
    ui.notifications.warn(`A divisão não fecha com o total (diferença de T$ ${fmtTS(total - soma)}). Nada foi distribuído.`);
    return null;
  }
  return r;
}

async function executarDistribuicao(estado, { itens, divisao = {} }) {
  const resumo = new Map(); // actorId -> { moedas, itens: [] }
  const reg = (id) => {
    if (!resumo.has(id)) resumo.set(id, { moedas: { tc: 0, tp: 0, to: 0 }, itens: [] });
    return resumo.get(id);
  };
  const avisos = [];

  // Moedas (divisão confirmada pelo mestre)
  for (const [id, d] of Object.entries(divisao)) {
    if (!emTC(d)) continue; // quem ficou sem moedas não aparece no resumo
    const m = reg(id).moedas;
    m.to += d.to;
    m.tp += d.tp;
    m.tc += d.tc;
  }

  // Itens
  for (const ent of estado.entradas) {
    const id = itens[ent.id];
    if (id) reg(id).itens.push(ent);
  }

  for (const [id, r] of resumo) {
    const ator = game.actors.get(id);
    if (!ator) continue;
    const m = r.moedas;
    if (m.tc || m.tp || m.to) {
      if (foundry.utils.hasProperty(ator, "system.dinheiro")) {
        const d = ator.system.dinheiro;
        await ator.update({
          "system.dinheiro.tc": (Number(d.tc) || 0) + m.tc,
          "system.dinheiro.tp": (Number(d.tp) || 0) + m.tp,
          "system.dinheiro.to": (Number(d.to) || 0) + m.to
        });
      } else avisos.push(`${ator.name}: a ficha não tem o campo de dinheiro do Tormenta20; entregue as moedas manualmente.`);
    }
    if (r.itens.length) {
      const dados = [];
      for (const ent of r.itens) dados.push(await dadosDoItem(ent, estado, ator));
      for (const d of dados) d._id ??= foundry.utils.randomID();
      await ator.createEmbeddedDocuments("Item", dados, { keepId: true });
    }
  }

  const linhas = [...resumo]
    .map(([id, r]) => {
      const nome = esc(game.actors.get(id)?.name ?? "?");
      const partes = [];
      if (r.moedas.tc || r.moedas.tp || r.moedas.to) partes.push(textoMoedas(r.moedas));
      partes.push(...r.itens.map((e) => esc(nomeCompleto(e)) + (e.quantidade > 1 ? ` ×${e.quantidade}` : "")));
      return `<li><strong>${nome}:</strong> ${partes.join("; ")}</li>`;
    })
    .join("");
  await ChatMessage.create({
    speaker: { alias: "Tesouro" },
    content: `<div class="t20t-chat"><h3><i class="fa-solid fa-gem"></i> Tesouro distribuído</h3>
      <p>ND ${esc(estado.nd)} · ${esc(ROTULO_TESOURO[estado.tipo])}</p><ul>${linhas || "<li>Nada foi entregue.</li>"}</ul></div>`
  });

  avisos.push(...avisosItens.splice(0));
  for (const a of avisos) ui.notifications.warn(a, { permanent: true });
  await alterar((e) => void (e.distribuido = true));
  ui.notifications.info("Tesouro distribuído!");
}

export { tabelas, somarTibares };
