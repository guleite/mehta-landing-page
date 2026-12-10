# Mehta · Landing page com simulador de layout

Landing page de apresentação para a Mehta Construções Industrializadas. O usuário desenha a planta do terreno (ou envia a planta baixa), informa a finalidade e a quantidade de pessoas e recebe uma proposta visual de distribuição de containers sobre a própria planta, com o dimensionamento da estrutura.

## Como abrir

- **Mais simples:** dê dois cliques em `index.html` (Chrome ou Edge).
- **Com servidor local** (recomendado para apresentar):
  ```
  python -m http.server 5517
  ```
  e acesse `http://localhost:5517`.

É preciso internet para as fontes (Google Fonts) e para ler PDFs (pdf.js via CDN). O editor de desenho, as imagens e as plantas de exemplo funcionam offline.

## Estrutura

| Arquivo | Conteúdo |
|---|---|
| `index.html` | Estrutura da página: hero, como funciona, simulador, soluções, diferenciais, sobre, contato e rodapé |
| `css/style.css` | Identidade visual (laranja `#FF7300`, grafite `#4A4A4A`, ardósia `#516672`, lavanda; Mulish + Roboto Slab) |
| `js/geometry.js` | Geometria exata da planta desenhada: formas, união e subtração de áreas, metragens, cotas e perímetro |
| `js/editor.js` | Editor de desenho da planta (ferramentas, seleção, alças, medidas, desfazer/refazer, exportação da planta) |
| `js/catalog.js` | Catálogo dos modelos-padrão (MT, CE, mini sanitários CE 180 e MGM): medidas dos catálogos técnicos, usos, louças e chuveiros |
| `js/planner.js` | Leitura da planta enviada, premissas de dimensionamento, escolha dos modelos e distribuição na planta |
| `assets/modulos/` | Renderizações 3D dos modelos (do site mehta.com.br), em WebP |
| `js/app.js` | Interface: etapas, upload, formulário, visualização, ajustes, relatório, exportação PNG e contato |

## Como o simulador funciona

### 1. Planta do terreno: desenhar ou enviar

**Desenhar a planta** (padrão):

- **Camadas:** *Terreno* e *Edificação existente*. Edificações aparecem hachuradas em cinza e não recebem containers; o terreno disponível aparece em laranja.
- **Formas:** retângulo, quadrado, triângulo (isósceles ou retângulo, com espelhamento), círculo e desenho livre (caneta).
- **Inserir área:** a forma é somada à geometria (amplia ou complementa o desenho).
- **Recortar área:** a forma é subtraída. Só a parte sobreposta sai, o resto do desenho fica. Serve para recortes, reentrâncias, chanfros e furos.
- **Medidas:** cada forma pode ser ajustada por largura, profundidade, área (m²), rotação e posição. As cotas de todos os lados aparecem na planta. Há atalhos para criar um terreno retangular ou uma edificação a partir de frente × fundo.
- **Metragens automáticas:** área do terreno, área edificada (só a parte dentro do terreno), área disponível e perímetro, recalculadas a cada inserção ou recorte.
- **Área da matrícula/escritura:** opcional, para conferir o desenho. O botão *Ajustar desenho* escala a planta para a área informada.
- **Edição:** seleção com alças (redimensionar e girar), mover arrastando ou com as setas, duplicar, excluir, desfazer/refazer, ímã (vértices e grade de 0,5 m), zoom e deslocamento.
- **Atalhos:** V selecionar · H mover vista · R retângulo · Q quadrado · T triângulo · C círculo · P caneta · Delete apaga · Ctrl+Z/Ctrl+Y · Ctrl+D duplica · espaço + arrastar desloca a vista.

**Enviar arquivo:** PDF (1ª página), JPG, PNG ou WEBP, até 20 MB. A planta é lida automaticamente: regiões fechadas viram terrenos, e edificações hachuradas, árvores e textos viram obstáculos. A escala é calibrada pela **largura** do terreno ou pela **área total** em m². Se a detecção falhar, o usuário marca a área manualmente.

### 2. Seu projeto: finalidade e pessoas

O usuário escolhe **uma ou mais finalidades** (há o atalho *Selecionar todas*), informa a **quantidade de pessoas** (botões de 1 em 1 ou digitando) e a **linha de módulos** (automática, habitáveis CE, marítimos MT ou mini galpões MGM). Conforme a finalidade, aparecem campos extras: tipo de cama (alojamento), área de almoxarifado ou armazenagem, pessoas no escritório de obra e área de jogos.

**Premissas aplicadas (mapeamento Mehta):**

| Item | Regra |
|---|---|
| Escritório | 6 m² por pessoa |
| Almoxarifado | sem mínimo: área informada conforme a demanda |
| Alojamento com camas | 3,5 m² por pessoa |
| Alojamento com beliches | 4,5 m² por beliche (2 pessoas) |
| Vasos sanitários | 1 a cada 20 pessoas |
| Chuveiros, mictórios e lavatórios | 1 a cada 10 pessoas |
| Vestiário | (1,5 − N ÷ 1000) m² por pessoa, até 750 pessoas (acima disso, mantém 0,75 m²) |
| Refeitório | 1,0 m² por pessoa |
| Área de jogos | 2,0 m² por pessoa (opcional) |

**Escolha dos modelos (catálogos MT, CE e MGM):**

- Salas e salões em módulos CE acopláveis: CE 602 (independente), CE 601 + CE 601 (sala dupla) ou CE 601 + CE 600 + CE 601 (salão triplo); versões de 3 m (CE 30x) quando as de 6 m não cabem.
- Salões grandes (a partir de 45 m², linha automática) e almoxarifados a partir de 60 m² em mini galpão MGM: o menor modelo das séries 200 (3,80 m) ou 300 (5,62 m) que atende a área.
- Sanitários: a combinação de menor área que atende vasos, mictórios, lavatórios e chuveiros, a partir das louças de cada modelo (CE 604, CE 605, CE 606, CE 304…; ou MT 604.2, MT 605.2, MT 606…). Mini sanitários CE 180 só para equipes pequenas.
- Almoxarifado e depósito em container marítimo (MT 601.1, MT 1200, MT 301…) ou em mini galpão.
- Portaria em CE 303.1 e ambulatório em CE 603 (escritórios com banheiro).

Com várias finalidades, os programas são somados e as estruturas comuns (sanitários, vestiário, refeitório, escritório, almoxarifado e área de jogos) entram uma vez só, com a maior exigência. A quantidade de pessoas vale para todas as finalidades selecionadas; a implantação segue a primeira finalidade da lista.

**Depósito / Almoxarifado** é dimensionado pela quantidade de materiais: a área de armazenagem em m² (sem mínimo). Com só essa finalidade marcada, o campo de pessoas some e o programa inclui um módulo de controle e um banheiro de apoio.

Uma prévia do programa, com os modelos e quantidades, aparece em tempo real no formulário.

### 3. Distribuição

- Cada modelo é implantado com as medidas reais do catálogo: salas acopladas como um bloco único e mini galpões com o beiral de 1,20 m.
- Os modelos que não cabem no terreno são trocados por versões menores do catálogo.
- Sanitários são implantados antes dos salões: se faltar área, os salões empilháveis vão para o 2º nível.
- Cada finalidade tem uma estratégia própria:
  - perimetral para canteiro, comercial e eventos
  - fileiras para alojamento, escritório e saúde
  - linear com pátio para depósito
- Todas mantêm afastamento das divisas e das edificações existentes e uma faixa de acesso livre de 4 m na frente.
- Quando a área não comporta o programa, os módulos empilháveis vão para o 2º nível. O que não couber é informado.

### 4. Resultado

- Planta com os módulos numerados e coloridos por uso (divisões dos módulos acoplados e cobertura dos galpões).
- Logo abaixo do simulador, **"Esta é uma representação visual dos módulos escolhidos"**: um card por modelo com a renderização 3D, nome (ex.: CE 604), linha, uso no projeto, descrição, dimensões (C × L × A), pé-direito, área interna, louças e chuveiros e itens inclusos.
- Quadro com terreno, área edificada, área disponível, ocupação e área livre.
- Dimensionamento explicado item a item.
- Ajuste manual: arrastar e girar os módulos (conflitos ficam em vermelho).
- Comparação com a planta original, PNG com a identidade da Mehta e envio para orçamento.

## Limitações desta versão (apresentação de layout)

- Tudo roda no navegador, sem servidor. O formulário de contato **não envia** dados: apenas mostra a confirmação.
- Na planta enviada, as áreas são **estimativas** a partir da imagem. Plantas muito poluídas podem exigir a marcação manual da área ou o desenho da planta.
- O dimensionamento é uma estimativa preliminar: a quantidade de sanitários, chuveiros e áreas de apoio deve ser confirmada pela engenharia conforme as normas aplicáveis ao caso.
- Arquivos DWG não são lidos diretamente; é preciso exportar em PDF ou desenhar a planta.

## Próximos passos sugeridos para produção

- Integrar o formulário ao CRM ou e-mail da Mehta, anexando o PNG da proposta.
- Usar um modelo de visão computacional ou IA no servidor para plantas complexas (identificar cômodos, cotas e norte automaticamente).
- Incluir os modelos CF (vão livre) e preços por modelo, para gerar o orçamento estimado junto com a proposta.
