/**
 * Itens "prontos para uso" na hora de entregar o tesouro:
 *  - poções viram consumíveis de verdade (a poção do compêndio do sistema ou, sem ela,
 *    uma feita da magia como o "Preparar Poção" do Tormenta20), com efeito e rolagens;
 *  - itens superiores e mágicos recebem as melhorias, os encantos e o material especial com os
 *    efeitos ativos: os do compêndio "Melhorias e Encantos" do próprio Tormenta20, quando ele os tem,
 *    e os do catálogo do módulo (data/aprimoramentos.json) para o resto (Heróis e Deuses de Arton).
 *    Se o módulo opcional "T20 Hayd — Itens Superiores e Mágicos" (t20-hayd-itens) estiver ativo,
 *    o item é montado por ele, com as automações e a aba dele; sem ele, tudo funciona igual.
 */
import { MODULE_ID, ehEscudo } from "./gerador.js";
import { esc } from "./acoes.js";

const normalizar = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

/** Sem o que vem entre parênteses e com espaços simples: "Espinhosa (Armadura)" → "espinhosa". */
const nomeSimples = (s) => normalizar(s).replace(/\s*\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();

/** Ignora o gênero: "Banhada a ouro" e "Banhado a Ouro" ficam iguais. */
const semGenero = (s) => s.replace(/a\b/g, "o");

/* -------------------------------------------- */
/*  Poções                                      */
/* -------------------------------------------- */

const FORMAS = {
  pocao: { rotulo: "Poção", icone: "pocao" },
  oleo: { rotulo: "Óleo", icone: "pocao-oleo" },
  granada: { rotulo: "Granada", icone: "pocao-granada" }
};

const NUMEROS = { um: "1", uma: "1", dois: "2", duas: "2", tres: "3", quatro: "4", cinco: "5", seis: "6" };
const palavras = (s) => normalizar(s).replace(/[();,]/g, " ").split(/\s+/).filter(Boolean).map((p) => NUMEROS[p] ?? p);

/** "Bola de Fogo (granada; aprimoramento para 10d6 de dano)" → magia, forma e aprimoramentos. */
export function lerPocao(nome) {
  const m = String(nome).match(/^(.*?)\s*\((.*)\)\s*$/);
  const magia = (m ? m[1] : nome).trim();
  let forma = null;
  const extras = [];
  for (const p of (m ? m[2].split(";") : []).map((s) => s.trim()).filter(Boolean)) {
    if (/^óleo$/i.test(p)) forma = "oleo";
    else if (/^granada$/i.test(p)) forma = "granada";
    else extras.push(p);
  }
  return { magia, forma, extras };
}

/**
 * Procura a poção pronta nos compêndios: "Poção/Óleo/Granada de <magia>", e, com aprimoramento,
 * a versão cujo parêntese bate com ele ("(10d6)", "(cena)", "(3 atributos)"...).
 * @returns {{achado: object|null, aprimorada: boolean}}
 */
function acharPocaoPronta(p, idx) {
  const formas = p.forma ? [p.forma] : ["pocao", "oleo", "granada"];
  const textoExtras = new Set(palavras(p.extras.join(" ")));
  let base = null;
  for (const f of formas) {
    const prefixo = `${normalizar(FORMAS[f].rotulo)} de ${normalizar(p.magia)}`;
    if (p.extras.length) {
      for (const [chave, valor] of idx) {
        if (!chave.startsWith(`${prefixo} (`) || valor.tipo !== "consumivel") continue;
        const dentro = palavras(chave.slice(prefixo.length));
        if (dentro.length && dentro.every((w) => textoExtras.has(w))) return { achado: valor, aprimorada: true };
      }
    }
    const v = idx.get(prefixo);
    if (v?.tipo === "consumivel") base ??= v;
  }
  return { achado: base, aprimorada: !p.extras.length };
}

/** Uuid para "ver descrição" de uma poção: a poção pronta, senão a magia. */
export function uuidDaPocao(ent, idx) {
  const p = lerPocao(ent.base ?? ent.nome);
  const { achado } = acharPocaoPronta(p, idx);
  if (achado) return achado.uuid;
  const magia = idx.get(normalizar(p.magia));
  return magia?.tipo === "magia" ? magia.uuid : null;
}

/** Converte a magia em poção como o "Preparar Poção" do sistema (sem aprimoramentos de uso). */
function pocaoDaMagia(magia, p) {
  const m = magia.toObject();
  const forma = p.forma ?? (m.system.area ? "granada" : /objeto/i.test(m.system.alvo ?? "") ? "oleo" : "pocao");
  const nome = `${FORMAS[forma].rotulo} de ${magia.name}`;
  const system = foundry.utils.deepClone(m.system);
  system.tipo = "potion";
  system.espacos = 0.5;
  system.rolled = [];
  system.ativacao = { ...(system.ativacao ?? {}), custo: 0 };
  // poção não é sustentada: dura a cena (como as poções do compêndio do sistema)
  if (system.duracao?.units === "sust") system.duracao = { ...system.duracao, units: "scene" };
  if (forma === "pocao") system.alvo = "";
  return {
    name: nome,
    type: "consumivel",
    img: `systems/tormenta20/icons/itens/itens-magicos/${FORMAS[forma].icone}.webp`,
    system,
    // só o efeito da própria magia; os aprimoramentos opcionais (de uso) ficam de fora
    effects: (m.effects ?? []).filter((e) => !e.system?.onuse && !e.flags?.tormenta20?.onuse).map((e) => ({ ...e, name: nome })),
    flags: { core: { sourceId: magia.uuid } }
  };
}

/** Aplica no item o que o aprimoramento diz e dá para automatizar: fórmula de dano/cura e duração cena. */
function aplicarExtras(dados, extras) {
  const texto = extras.join("; ");
  const formula = texto.match(/\b(\d+d\d+(?:\s*[+-]\s*\d+)?)/)?.[1]?.replace(/\s+/g, "");
  const rolagem = (dados.system.rolls ?? []).find((r) => r.type === "dano" && r.parts?.[0]?.[0]);
  const feitos = [];
  if (formula && rolagem) {
    rolagem.parts[0][0] = formula;
    feitos.push(formula);
  }
  if (/duração cena/i.test(texto) && dados.system.duracao) {
    dados.system.duracao = { ...dados.system.duracao, value: 0, units: "scene" };
    feitos.push("cena");
  }
  return feitos;
}

/**
 * Dados de uma poção pronta para uso, ou null se nem a poção nem a magia estão nos compêndios.
 * @param {object} ent   entrada do tesouro (categoria "pocao")
 * @param {Map} idx      índice nome normalizado → { uuid, preco, tipo }
 */
export async function dadosDaPocao(ent, idx) {
  const p = lerPocao(ent.base ?? ent.nome);
  const { achado, aprimorada } = acharPocaoPronta(p, idx);
  let dados = null;
  const pronta = achado ? await fromUuid(achado.uuid) : null;
  if (pronta) {
    dados = pronta.toObject();
    dados.flags = foundry.utils.mergeObject(dados.flags ?? {}, { core: { sourceId: pronta.uuid } });
  } else {
    const v = idx.get(normalizar(p.magia));
    const magia = v?.tipo === "magia" ? await fromUuid(v.uuid) : null;
    if (!magia) return null;
    dados = pocaoDaMagia(magia, p);
  }
  delete dados._id;
  delete dados._stats;
  delete dados.folder;
  delete dados.sort;
  delete dados.ownership;
  for (const e of dados.effects ?? []) delete e._id;

  // aprimoramento que a poção pronta não tem: aplica o que der e registra na descrição
  if (p.extras.length && !(pronta && aprimorada)) {
    aplicarExtras(dados, p.extras);
    dados.name = `${dados.name} (${p.extras.join("; ")})`;
    const nota = `<p><strong>Aprimoramento:</strong> ${esc(p.extras.join("; "))}</p>`;
    foundry.utils.setProperty(dados, "system.description.value", nota + (dados.system?.description?.value ?? ""));
  }
  if (ent.valor != null) dados.system.preco = ent.valor;
  dados.system.qtd = ent.quantidade ?? 1;
  return dados;
}

/* -------------------------------------------- */
/*  Melhorias, encantos e materiais             */
/* -------------------------------------------- */

let catalogo = null;

/** Catálogo próprio (data/aprimoramentos.json; gerado por tools/gerar-aprimoramentos.mjs). */
async function carregarCatalogo() {
  if (catalogo) return catalogo;
  const resp = await fetch(foundry.utils.getRoute(`modules/${MODULE_ID}/data/aprimoramentos.json`));
  if (!resp.ok) throw new Error(`${MODULE_ID} | não foi possível carregar data/aprimoramentos.json (${resp.status})`);
  catalogo = (await resp.json()).entradas;
  return catalogo;
}

const ehV14 = () => (game.release?.generation ?? 13) >= 14;

/** Categoria do item sorteado: arma, armadura, escudo ou esotérico. */
function categoriaDe(ent) {
  if (ent.subtipo === "armadura") return ehEscudo(ent.base ?? ent.nome) ? "escudo" : "armadura";
  return ent.subtipo === "esoterico" ? "esoterico" : "arma";
}

/** Tipo de item do Tormenta20 1.6 (system.upgrades.itemType). */
const TIPO_NATIVO = { arma: "weapon", armadura: "armor", escudo: "shield", esoterico: "esoteric" };
/** Categoria de material: a armadura se divide em leve e pesada. */
const varianteMaterial = (cat, dados) => (cat === "armadura" ? (dados.system?.tipo === "leve" ? "armaduraLeve" : "armaduraPesada") : cat);

/** Nomes da tabela de tesouro que não batem com o catálogo. */
const APELIDOS = { espinhos: "espinhoso" };

const mesmoNome = (a, b) => normalizar(a) === normalizar(b);
const nomeParecido = (a, b) => nomeSimples(a) === nomeSimples(b);
const nomeSemGenero = (a, b) => semGenero(nomeSimples(a)) === semGenero(nomeSimples(b));

/** Chave do catálogo para um nome da tabela, preferindo o que serve na categoria do item. */
function acharChave(cat, nome, categoria, tipoPreferido) {
  const alvo = APELIDOS[nomeSimples(nome)] ?? nome;
  const todas = Object.entries(cat).filter(([, d]) => d.tipo !== "material");
  todas.sort(([, a], [, b]) => (b.tipo === tipoPreferido) - (a.tipo === tipoPreferido));
  const serve = (d) => Boolean(d.efeitos?.[categoria]);
  for (const exigir of [true, false]) {
    for (const comparar of [mesmoNome, nomeParecido, nomeSemGenero]) {
      const achado = todas.find(([, d]) => comparar(d.nome, alvo) && (!exigir || serve(d)));
      if (achado) return achado[0];
    }
  }
  return null;
}

const acharMaterial = (cat, nome) =>
  Object.entries(cat).find(([, d]) => d.tipo === "material" && nomeParecido(d.nome, nome))?.[0] ?? null;

/**
 * Lê os detalhes do item sorteado ("Pungente (inclui pré-requisito)", "Material especial (adamante)").
 * Quem "inclui pré-requisito" leva o pré-requisito junto, antes dele.
 * @returns {{escolhidas: {key:string, material?:boolean}[], faltando: string[]}}
 */
function lerDetalhes(cat, ent, categoria) {
  const tipoPreferido = ent.categoria === "superior" ? "melhoria" : "encanto";
  const escolhidas = [];
  const faltando = [];
  const tem = new Set();
  const incluir = (key, material = false) => {
    if (tem.has(key)) return;
    tem.add(key);
    escolhidas.push({ key, material });
  };
  for (const detalhe of ent.detalhes ?? []) {
    const comPre = /\(inclui pré-requisito\)/i.test(detalhe);
    const rotulo = detalhe.replace(/\s*\(inclui pré-requisito\)/i, "").trim();
    const mat = rotulo.match(/^material especial\s*\((.+)\)$/i);
    if (mat) {
      const key = acharMaterial(cat, mat[1]);
      if (key) incluir(key, true);
      else faltando.push(rotulo);
      continue;
    }
    const key = acharChave(cat, rotulo, categoria, tipoPreferido);
    if (!key) {
      faltando.push(rotulo);
      continue;
    }
    if (comPre) {
      const pre = (cat[key].prereqs ?? []).filter((k) => k !== "*" && cat[k]);
      for (const k of cat[key].prereqAlternativo ? pre.slice(0, 1) : pre) incluir(k);
    }
    incluir(key);
  }
  return { escolhidas, faltando };
}

/* ---------- Descrição dos chips (tooltip da tela) ---------- */

/** Carrega o catálogo de antemão, para a tela poder descrever os chips sem esperar. */
export async function prepararCatalogo() {
  try {
    await carregarCatalogo();
  } catch (err) {
    console.warn(err);
  }
}

const TIPO_ROTULO = { melhoria: "Melhoria", encanto: "Encanto", material: "Material especial" };

/** Uma linha do tooltip: nome, tipo · fonte e o benefício. */
function blocoDescricao(def) {
  const meta = [TIPO_ROTULO[def.tipo], def.fonte].filter(Boolean).join(" · ");
  return `<div class="t20t-dica-item"><strong>${esc(def.nome)}</strong>${meta ? ` <small>${esc(meta)}</small>` : ""}<p>${esc(def.beneficio ?? "Sem descrição.")}</p></div>`;
}

/**
 * HTML do tooltip de um detalhe do item ("Pungente (inclui pré-requisito)", "Material especial (adamante)").
 * Síncrono: devolve null se o catálogo ainda não carregou ou o detalhe não for uma melhoria/encanto conhecido.
 */
export function descricaoDetalhe(ent, detalhe) {
  if (!catalogo || !["superior", "magico"].includes(ent.categoria) || ent.especifico || ent.subtipo === "acessorio") return null;
  const r = lerDetalhes(catalogo, { ...ent, detalhes: [detalhe] }, categoriaDe(ent));
  if (!r.escolhidas.length) return null;
  const principal = r.escolhidas.at(-1);
  const pre = r.escolhidas.slice(0, -1);
  let html = blocoDescricao(catalogo[principal.key]);
  if (pre.length) html += `<div class="t20t-dica-pre">Inclui o pré-requisito:</div>${pre.map((p) => blocoDescricao(catalogo[p.key])).join("")}`;
  return html;
}

/* ---------- Compêndio "Melhorias e Encantos" do Tormenta20 1.6 ---------- */

const TIPO_UPGRADE = { melhoria: "improvement", encanto: "enchantment", material: "material" };

/** Entrada do compêndio do sistema com este nome, para este tipo de item (ou nada). */
function acharNativo(def, tipoNativo) {
  const lista = CONFIG.upgradeEffects;
  if (!Array.isArray(lista) || !tipoNativo) return null;
  const tipo = TIPO_UPGRADE[def.tipo];
  const serve = (e) => e.type === tipo && (e.itemType?.has?.(tipoNativo) ?? [...(e.itemType ?? [])].includes(tipoNativo));
  for (const comparar of [mesmoNome, nomeParecido, nomeSemGenero]) {
    const achado = lista.find((e) => serve(e) && comparar(e.name, def.nome));
    if (achado) return achado;
  }
  return null;
}

/** "Material Especial", a melhoria do sistema que acompanha o material. */
const melhoriaMaterialNativa = (tipoNativo) =>
  (CONFIG.upgradeEffects ?? []).find((e) => e.type === "improvement" && nomeParecido(e.name, "Material Especial") && [...(e.itemType ?? [])].includes(tipoNativo)) ?? null;

/** Dados do efeito do compêndio, do jeito que o sistema cria ao escolher na ficha. */
async function efeitoNativo(uuid) {
  const doc = await fromUuid(uuid);
  if (!doc) return null;
  const dados = game.items.fromCompendium(doc);
  // garante o vínculo com o compêndio: é por ele que a ficha reconhece o efeito depois
  dados._stats = { ...(dados._stats ?? {}), compendiumSource: uuid };
  return dados;
}

/* ---------- Catálogo próprio: formato 1.5 → 1.6 ---------- */

const MODO_PARA_TIPO = { 0: "custom", 1: "multiply", 2: "add", 3: "downgrade", 4: "upgrade", 5: "override" };
const TIPOS_DE_USO = ["self", "ability", "attack", "consumable", "equipment", "power", "skill", "spell"];

/** Converte o efeito do catálogo (formato do Tormenta20 1.5) para o 1.6. */
function efeitoParaV14(ef) {
  const e = foundry.utils.deepClone(ef);
  const t = e.flags?.tormenta20 ?? {};
  e.system ??= {};
  e.system.changes = (e.changes ?? []).map((c) => ({
    key: c.key,
    value: String(c.value ?? ""),
    type: MODO_PARA_TIPO[Number(c.mode ?? 2)] ?? "add",
    phase: "initial",
    priority: c.priority ?? null
  }));
  delete e.changes;
  const d = e.duration;
  if (d && d.value === undefined) {
    const unidade = ["rounds", "turns", "seconds"].find((u) => typeof d[u] === "number");
    e.duration = unidade ? { value: d[unidade], units: unidade, expiry: "turnStart" } : { value: null, expiry: null };
  }
  // efeito de uso do próprio item fica sem duração (senão some da janela de uso)
  if (t.durationScene && !t.onuse) e.duration = { value: null, units: "rounds", expiry: "sceneEnd" };
  if ("onuse" in t) {
    e.system.onuse = Boolean(t.onuse);
    if (t.onuse) {
      const nomes = typeof t.items === "string" ? t.items.split(/[;,]/).map((s) => s.trim()).filter(Boolean) : [];
      const custo = t.custo === undefined || t.custo === null || t.custo === "" ? null : Number(t.custo);
      e.system.abilityUse = {
        automatic: !e.disabled,
        aumenta: Boolean(t.aumenta),
        custo: Number.isFinite(custo) ? custo : null,
        names: nomes,
        types: TIPOS_DE_USO.filter((k) => t[k])
      };
      e.disabled = true; // no 1.6, "automático" é o que antes era "não suspenso"
    }
  }
  // o cartão do chat do 1.6 lê a descrição como um elemento só
  if (typeof e.description === "string" && (e.description.match(/<p>/g) ?? []).length > 1) e.description = `<div>${e.description}</div>`;
  for (const k of ["onuse", "durationScene", "items", "custo", "aumenta", ...TIPOS_DE_USO]) delete e.flags?.tormenta20?.[k];
  return e;
}

/** Efeitos do catálogo para esta categoria, com o nome do item e prontos para a versão do sistema. */
function efeitosDoCatalogo(def, categoria, nomeItem, origem) {
  const lista = def.efeitos?.[categoria] ?? Object.values(def.efeitos ?? {})[0] ?? [];
  const texto = JSON.stringify(lista).replaceAll("{item}", nomeItem.replace(/["\\]/g, ""));
  return JSON.parse(texto).map((ef) => {
    const e = ehV14() ? efeitoParaV14(ef) : ef;
    if (origem) e.origin = origem;
    return e;
  });
}

/* ---------- Integração opcional: T20 Hayd — Itens Superiores e Mágicos ---------- */

const HAYD = "t20-hayd-itens";

/** API do t20-hayd-itens, se ele estiver ativo e tiver a montagem em lote; senão, null. */
function apiHayd() {
  const mod = game.modules.get(HAYD);
  if (!mod?.active) return null;
  const api = mod.api ?? globalThis.t20HaydItens;
  return typeof api?.efeitos?.montarDadosAprimorados === "function" && typeof api?.catalogo?.obterEntrada === "function" ? api : null;
}

/**
 * Monta o item pelo Hayd (as chaves do catálogo do módulo são as do Hayd, de onde ele foi gerado).
 * Devolve null se alguma entrada não existir no Hayd instalado: aí o caminho próprio cuida do item.
 */
function montarPeloHayd(api, dados, ent, escolhidas, ator) {
  const materiais = api.catalogo.obterMateriais?.() ?? {};
  const existe = ({ key, material }) => (material ? Boolean(materiais[key]) : Boolean(api.catalogo.obterEntrada(key)));
  if (!escolhidas.every(existe)) return null;
  const entradas = escolhidas.map(({ key, material }) => (material ? { key, tipo: "material" } : { key }));
  // preço: o do Hayd (base do compêndio + aprimoramentos), a não ser que o mestre tenha editado o valor
  const precoFinal = ent.editado && !ent.valorAuto && ent.valor != null ? ent.valor : null;
  const pronto = api.efeitos.montarDadosAprimorados(dados, entradas, { precoFinal, ator });
  if (ent.categoria === "magico") foundry.utils.setProperty(pronto, `flags.${HAYD}.magico`, true);
  return pronto;
}

/**
 * Aplica as melhorias, os encantos e o material especial nos dados do item (antes de criá-lo).
 * Com o t20-hayd-itens ativo, quem monta é ele; senão, o compêndio do sistema quando ele tem a
 * entrada e o catálogo do módulo para o resto.
 * @param {object} dados  dados do item base (toObject(), com _id)
 * @param {object} ent    entrada do tesouro
 * @param {Actor} [ator]  quem vai receber (para a origem dos efeitos)
 * @returns {Promise<{dados: object, nomes: string[], faltando: string[], precoPronto: boolean}|null>}
 *   null se não há o que aplicar; precoPronto = o preço já foi calculado (pelo Hayd)
 */
export async function aplicarAprimoramentos(dados, ent, ator = null) {
  if (!ent.detalhes?.length) return null;
  const cat = await carregarCatalogo();
  const categoria = categoriaDe(ent);
  const tipoNativo = TIPO_NATIVO[categoria];
  const usarNativo = ehV14() && Array.isArray(CONFIG.upgradeEffects) && foundry.utils.hasProperty(dados, "system.upgrades");
  const { escolhidas, faltando } = lerDetalhes(cat, ent, categoria);
  if (!escolhidas.length) return { dados, nomes: [], faltando, precoPronto: false };
  const nomesDe = () => escolhidas.map(({ key }) => cat[key].nome.replace(/\s*\([^)]*\)/g, ""));

  const hayd = apiHayd();
  if (hayd) {
    try {
      const pronto = montarPeloHayd(hayd, dados, ent, escolhidas, ator);
      if (pronto) return { dados: pronto, nomes: nomesDe(), faltando, precoPronto: true };
    } catch (err) {
      console.warn(`${MODULE_ID} | o t20-hayd-itens não montou ${ent.nome}; usando as automações do próprio módulo`, err);
    }
  }

  const origem = ator && dados._id ? `${ator.uuid}.Item.${dados._id}` : null;
  const upgrades = { improvement: new Set(), material: new Set(), enchantment: new Set() };
  /** key → efeitos montados pelo catálogo (para a substituição: Atroz no lugar de Cruel) */
  const doCatalogo = new Map();
  const efeitos = [];
  const nomes = [];

  for (const { key, material } of escolhidas) {
    const def = cat[key];
    nomes.push(def.nome.replace(/\s*\([^)]*\)/g, ""));
    const nativo = usarNativo ? acharNativo(def, tipoNativo) : null;
    if (nativo) {
      const ef = await efeitoNativo(nativo.uuid);
      if (ef) {
        upgrades[nativo.type]?.add(nativo.uuid);
        efeitos.push(ef);
        if (material) {
          const mm = melhoriaMaterialNativa(tipoNativo);
          if (mm && !upgrades.improvement.has(mm.uuid)) {
            const efm = await efeitoNativo(mm.uuid);
            if (efm) {
              upgrades.improvement.add(mm.uuid);
              efeitos.push(efm);
            }
          }
        }
        continue;
      }
    }
    const lista = efeitosDoCatalogo(def, material ? varianteMaterial(categoria, dados) : categoria, dados.name ?? ent.nome, origem);
    doCatalogo.set(key, lista);
    // os bônus não acumulam: quem substitui (Atroz, Pungente...) tira os efeitos do substituído
    for (const k of def.substitui ?? []) doCatalogo.delete(k);
  }
  for (const lista of doCatalogo.values()) efeitos.push(...lista);

  dados.effects = [...(dados.effects ?? []), ...efeitos];
  if (usarNativo) {
    const u = dados.system.upgrades;
    u.itemType = [...new Set([...(u.itemType ?? []), tipoNativo])];
    for (const [tipo, uuids] of Object.entries(upgrades)) {
      if (uuids.size) u[tipo] = [...new Set([...(u[tipo] ?? []), ...uuids])];
    }
  }
  return { dados, nomes, faltando, precoPronto: false };
}
