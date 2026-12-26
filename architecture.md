# OPERAÇÃO: INFILTRADO — Arquitetura

## Direção visual

Foram consideradas três direções:

1. **Arquivo de investigação noturno** — grafite, azul-petróleo e âmbar, com cartões que lembram fichas de evidência (probabilidade 0,58).
2. **Terminal tático** — preto, verde-laser e tipografia monoespacial em toda a interface (probabilidade 0,07).
3. **Clube clandestino** — marinho profundo, magenta e texturas de neon, com mais teatralidade (probabilidade 0,06).

A direção escolhida é **Arquivo de investigação noturno**.

### Design Movement
Editorial de investigação contemporânea: um painel de operações compacto, inspirado em dossiês, mapas de evidências e centrais de missão, mas com acabamento acessível para uso em celulares durante uma reunião entre amigos.

### Core Principles
- **Clareza sob pressão:** cada tela destaca uma ação principal e um próximo passo óbvio.
- **Suspense controlado:** contraste, micro-rótulos e linhas de evidência criam clima sem atrapalhar a leitura.
- **Privacidade visual:** informações sensíveis aparecem em áreas isoladas, com máscara explícita e retorno rápido ao estado oculto.
- **Toque primeiro:** áreas clicáveis grandes, espaçamento confortável e estados de erro/sucesso muito claros.

### Color Philosophy
O fundo quase preto-azulado cria a sensação de operação noturna. O azul-petróleo é a cor de contexto e sincronização; âmbar identifica atenção e investigação; vermelho coral marca perigo e ações irreversíveis; verde menta sinaliza missão concluída e vitória. A paleta usa poucos acentos, para que o significado das cores seja consistente durante a partida.

### Layout Paradigm
Estrutura de painel vertical com uma faixa de status fixa no topo, cartões empilhados e uma “linha de evidência” lateral que guia o olhar. A navegação principal fica no rodapé em telas de gestão; durante a partida, a interface se reduz a status, missão e ação.

### Signature Elements
- Marcador vertical âmbar no lado esquerdo de títulos e cartões críticos.
- Rótulos curtos em caixa alta com tracking amplo, como etiquetas de um dossiê.
- Brilho radial muito discreto atrás do conteúdo, usado para separar operações normais de estados de alerta.

### Interaction Philosophy
A interface confirma o que acabou de acontecer, bloqueia ações incompatíveis em vez de apenas escondê-las e oferece mensagens operacionais curtas. Ações destrutivas sempre passam por uma confirmação contextual. O personagem é tratado como dado privado: começa oculto ao entrar, pode ser revelado sob demanda e volta a ser ocultado quando a aba perde foco.

### Animation
Animações de entrada usam fade e deslocamento de 180–240 ms. O cronômetro não pulsa continuamente; só recebe uma marca visual quando entra em estado crítico. Estados de sucesso usam uma elevação curta do cartão e mudança de borda. Não há partículas, transições pesadas ou movimento que dificulte a leitura em celulares mais simples.

### Typography System
- **Display:** `Space Grotesk`, com peso 600–700 para o wordmark, títulos e contadores.
- **Interface:** `Inter`, com peso 400–700 para textos, botões e valores.
- **Meta/dossiê:** `IBM Plex Mono`, apenas para códigos de sala, IDs, horários e etiquetas técnicas.

A hierarquia é curta: título de tela, contexto/meta, valor principal, ação. Nenhum texto de suporte compete com o CTA principal.

### Brand Essence
Um jogo presencial de dedução social que transforma a casa em uma cena de investigação coordenada pelo próprio celular. Personalidade: **tenso, confiável, direto**.

### Brand Voice
Frases curtas, operacionais e sem humor que quebre o clima.
- “A operação começa quando todos estiverem prontos.”
- “Leitura confirmada. Evidência registrada.”

### Wordmark & Logo
O logotipo combina o nome em duas linhas com uma barra âmbar que atravessa o ponto dos dois-pontos, como uma mira minimalista. O símbolo reduzido é um quadrado aberto com um pequeno traço central, lembrando tanto uma mira quanto três cantos de um QR Code.

### Signature Brand Color
**Âmbar de evidência — `#f2b84b`**. É a cor proprietária usada para indicar investigação, foco e decisões que exigem atenção.

## Arquitetura técnica

- Aplicação estática composta por `index.html`, `style.css` e módulos ES em JavaScript puro.
- `game.js` concentra regras puras: validação, sorteio, distribuição de missões, elegibilidade, ações e condições de vitória.
- `locations.js` mantém o cadastro permanente de locais, geração de IDs e visualização de QR Codes.
- `missions.js` trata a lista individual, validação de leituras e atualização de progresso.
- `meetings.js` trata reuniões unificadas de corpo e prisão, fases e apuração agregada.
- `qr-reader.js` encapsula câmera e entrada manual de leitura, sem criar uma segunda confirmação de missão.
- `pdf-generator.js` gera a folha de impressão usando `jsPDF` quando disponível e imprime uma versão HTML segura como fallback.
- `firebase-config.js` é o único ponto para inserir a configuração do Firebase Realtime Database. O adaptador usa Firebase quando configurado e um armazenamento local explícito para permitir validação funcional do fluxo antes da configuração de produção.
- `app.js` coordena a navegação, renderização e listeners, mantendo as regras fora da camada visual.
- `public/manus-routes.json` declara as rotas de navegação da aplicação.

## Modelo de dados Firebase

```text
locations/{locationId}
  name: string
  qrToken: string
  active: boolean
  createdAt: number

rooms/{roomId}
  hostId: string
  config: object
  locationIds: string[]
  status: "lobby" | "running" | "meeting" | "finished" | "paused"
  remainingMs: number
  startedAt: number
  pausedAt: number|null
  participants/{playerId}
    name: string
    role: "killer" | "police" | "survivor"
    alive: boolean
    detained: boolean
    missions: { missionId: object }
    completedMissions: number
    arrestsRemaining: number
  meetings/{meetingId}
    type: "body" | "arrest"
    phase: "discussion" | "voting" | "result"
    targetId: string|null
    votes: { playerId: string }
  events/{eventId}
    type: string
    actorId: string
    createdAt: number
    payload: object
```

O cliente normal nunca renderiza os papéis de outros participantes. Em produção, as regras do Realtime Database devem limitar leituras e escritas por sala e jogador; esta primeira versão assume a limitação declarada no briefing de não usar autenticação.

## Ciclo de entrada

Após a configuração, a sala é criada em estado `lobby` com os nomes previstos, mas sem papéis ou missões sorteados. Cada aparelho escolhe uma identidade disponível no lobby. Quando todos os participantes estiverem marcados como `joined`, a sala muda para `running`, sorteia personagens e distribui missões de uma só vez. Assim, ninguém recebe informação de papel antes do início real da partida.
