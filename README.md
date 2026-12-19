# T20 — Gerador de Tesouros

Módulo do Foundry VTT para o sistema **Tormenta20**. Ele gera tesouros aleatórios pelas regras de *Tesouro por ND* e mostra o resultado numa tela de baú para toda a mesa. O mestre pode personalizar o tesouro antes de distribuí-lo, e os itens chegam às fichas dos personagens prontos para usar.

- **Foundry VTT:** v12 a v14 (verificado na 14.369)
- **Sistema:** Tormenta20
- **Módulos recomendados** (opcionais):
  - [T20 — ND do Encontro](https://github.com/prmlimajr/t20-calcular-nd-encontro): calcula o ND do encontro quando há várias ameaças.
  - T20 Hayd Itens: monta os itens superiores e mágicos com as automações dele.

## Instalação

Na tela de configuração do Foundry, vá em **Add-on Modules → Install Module** e cole o manifesto:

```
https://github.com/prmlimajr/t20-gerador-tesouro/releases/latest/download/module.json
```

Depois, ative o módulo num mundo Tormenta20.

## Como usar

### 1. Gerar o tesouro

Há três formas de começar:

- **Ao encerrar um combate:** o módulo pergunta o ND e o tipo de tesouro. O ND já vem sugerido: é o ND do encontro, se o *T20 — ND do Encontro* estiver ativo, ou o maior ND entre os inimigos.
- **Pelo botão** <kbd>💎 Gerar tesouro (T20)</kbd> nos controles de token (só o mestre).
- **Por macro:** veja a seção [API](#api).

Os tipos de tesouro são **Nenhum**, **Metade**, **Padrão** e **Dobro**.

### 2. Abrir o baú

O módulo sorteia um dos jogadores conectados para abrir o baú. As rolagens acontecem nesse momento, em nome de quem abriu. O mestre pode sortear outro jogador ou abrir o baú ele mesmo.

### 3. Conferir o resultado

A tela mostra:

- **Riquezas sorteadas:** moedas (TO, T$ e TC) e riquezas, com valor e espaços.
- **Itens sorteados:** itens diversos, equipamentos, poções e itens superiores e mágicos. Cada item mostra suas melhorias, encantos e o valor.
  - Clique no nome de um item para abrir a ficha dele no compêndio.
  - Passe o mouse sobre o chip de uma melhoria ou encanto para ver o que ela faz.
- **Valor estimado:** a soma de moedas, riquezas e itens. Os preços que as tabelas não informam vêm das fichas do compêndio.
- **Detalhes das rolagens:** cada dado rolado. Clique num item para ver as rolagens dele.

### 4. Participação dos jogadores

- **Quero este item:** o jogador avisa que quer um item. Itens pedidos por mais de um jogador aparecem como *disputados*.
- **Votar nas rolagens 2D:** quando a tabela manda rolar 2D, aparecem duas opções.
  - Cada jogador vota em uma delas.
  - O mestre vê o placar e decide com **Escolher**.
  - Enquanto a escolha estiver pendente, o valor estimado conta a opção mais barata.
- **Rerrolagem:** o mestre pode liberar um jogador para rerrolar uma linha da tabela.

As ações dos jogadores chegam ao mestre pelo socket do módulo, então o mestre precisa estar conectado.

### 5. Personalizar (mestre)

Em **Personalizar**, o mestre pode:

- editar, rerrolar, adicionar ou remover itens;
- ajustar as moedas;
- converter riquezas em moedas e trocar TC → T$ e T$ → TO.

### 6. Distribuir

**Distribuir tesouro** abre a divisão:

- As moedas são divididas em partes iguais entre os personagens, e o mestre pode ajustar os valores.
- Cada item vai para quem o pediu. Nos itens disputados, o mestre escolhe quem fica com ele.

O módulo coloca as moedas e os itens nas fichas e publica um resumo no chat.

## Itens prontos para usar

Os itens são criados nas fichas já com as automações:

- **Poções, óleos e granadas:** usam a poção pronta do compêndio do sistema, inclusive as aprimoradas, como *(cena)*, *(+3)* ou *(10d6)*. Se a poção não estiver no compêndio, o módulo a monta a partir da magia, do mesmo jeito que o sistema faz ao preparar uma poção.
- **Armas, armaduras, escudos e esotéricos superiores ou mágicos:** recebem as melhorias, os encantos e os materiais especiais sorteados.
  - Os aprimoramentos do livro básico vêm do compêndio de melhorias e encantos do Tormenta20 (1.6+) e aparecem na aba nativa do sistema.
  - Os demais vêm do catálogo do próprio módulo, que traz 190 melhorias, encantos e materiais, inclusive os de *Heróis de Arton* e *Ameaças de Arton*.
  - Pré-requisitos marcados como "inclui pré-requisito" entram junto, como Certeira em Pungente.
  - O preço da ficha é o valor calculado no tesouro.
- **Com o T20 Hayd Itens ativo:** os itens superiores e mágicos são montados por ele, com as automações dele, a aba *Melhorias & Encantos* e o preço calculado por ele.
  - Se o mestre editou o valor do item na tela, vale o valor editado.
  - Se algum aprimoramento não existir no Hayd, o módulo usa a própria montagem.

O módulo não depende do Hayd para nada. Quando um aprimoramento não tem definição em nenhum dos catálogos, o item é criado mesmo assim, e o mestre recebe um aviso para aplicá-lo à mão.

## Configurações

| Configuração | Padrão | O que faz |
| --- | --- | --- |
| Perguntar ao encerrar um combate | Ligada | Abre a pergunta de ND e tipo de tesouro quando o mestre encerra um combate. |
| Nome e espaços das riquezas | Pelo exemplo da planilha | Define como as riquezas são nomeadas. "Pelo exemplo" sorteia um dos exemplos da linha rolada. "Rolar 1d20" usa a tabela opcional de espaços. |

## API

Disponível em `game.modules.get("t20-gerador-tesouro").api`:

```js
const api = game.modules.get("t20-gerador-tesouro").api;

api.abrirPrompt();                          // pergunta ND e tipo (mestre)
api.gerar({ nd: "5", tipo: "padrao" });     // gera e mostra o baú
await api.gerarSemMostrar({ nd: "1/2", tipo: "dobro" }); // só gera; devolve o resultado
api.reabrir();                              // reabre o último tesouro
api.distribuir();                           // abre a distribuição
api.fechar();                               // fecha o tesouro
```

`tipo` aceita `nenhum`, `metade`, `padrao` ou `dobro`.

## Desenvolvimento

```
data/tabelas.json          tabelas de tesouro (geradas a partir da planilha)
data/aprimoramentos.json   catálogo de melhorias, encantos e materiais
scripts/gerador.js         rolagens nas tabelas (regras puras)
scripts/acoes.js           estado, socket, preços e distribuição
scripts/prontos.js         poções e aprimoramentos prontos para usar
scripts/tela.js            tela do baú
tools/                     ferramentas de geração dos dados (não vão no pacote)
```

- **Tabelas:** gere de novo a partir da planilha com:
  ```sh
  python3 tools/converter.py "T20 - Tabela de geração de tesouros.xlsx" data/tabelas.json
  ```
- **Catálogo de aprimoramentos:** é gerado a partir do T20 Hayd Itens. Rode com o repositório dele ao lado:
  ```sh
  node tools/gerar-aprimoramentos.mjs ../t20-hayd-itens
  ```
- **Release:** publicar um release no GitHub (tag `vX.Y.Z`) dispara o workflow que ajusta o `module.json` e anexa o `module.zip`.

## Créditos

- *Tormenta20* e o conteúdo de suas regras pertencem à Jambô Editora. Este é um módulo de fã, sem afiliação oficial.
- O catálogo de melhorias, encantos e materiais (`data/aprimoramentos.json`) é derivado do T20 Hayd Itens, © 2026 Hayd, sob licença MIT.
