<h1>
  @ffe-senai/smart40
  <br>
<sup>
  Contrato de eventos, bus e dev-tools da Estação SMART 4.0
</sup>
</h1>

Pacote compartilhado pelos módulos da [Estação SMART 4.0](https://github.com/ffe-senai/estacao-smart):

- **Contrato** (`schemaVersion` `0.2.0`): tipos dos eventos da Planta N2 (telemetria de cada estação e do robô, rastreabilidade, expedição, comandos e estado da conexão).
- **Bus:** `on` e `emit` sobre `window` com `CustomEvent`, no nome `smart40:<type>`.
- **Cliente do broker:** `connectBroker`, a única conexão WebSocket da página com a planta.
- **Safe State:** `getSafeState`, `useSafeState` e `commandBlockReason`, para os módulos saberem quando não mandar comandos e quando os dados estão congelados.
- **Notificações:** `notify`, para avisar o operador (o App Shell mostra o toast e toca o som).
- **ui-kit:** componentes industriais (LED, botões, mostrador, chave seletora, tabela) em React (`@ffe-senai/smart40/ui-kit`) e como Web Components (`@ffe-senai/smart40/ui-kit/elements`), gerados pelo compilador React → Web Component do próprio pacote.
- **Dev-tools:** Web Component `<smart40-devtools>` para disparar eventos, ver o log e simular cenários.

> ⚠️ **Comandos na planta física**<br>
> `command.requested` com `simulation: true` nunca chega ao CLP. Com `simulation: false`, quem decide é o agente local, que só escreve no CLP com `PERMITIR_ESCRITA=true` — ligar apenas na Fase 3 do protocolo NR10/NR12, com o instrutor presente.

### Mudanças da 0.2.0 (breaking)

| Mudança | Impacto |
|---|---|
| `station` (`estoque \| processo \| montagem \| expedicao`) obrigatório em `machine.telemetry` | Quem cria esse evento precisa informar a estação |
| `OFFLINE` em `MachineStatus` | CLP sem resposta; `switch` exaustivo ganha um caso |
| `station?` em `command.requested` | Estação de destino do comando (opcional) |
| `simulation: boolean` em `command.requested` | Antes era sempre `true` |
| `STATIONS` exportado | Lista das estações, para selects e validação |

## Instalação

```bash
npm i @ffe-senai/smart40
```

## Uso

```ts
import { on, emit, createEvent } from "@ffe-senai/smart40";

// Assinar: retorna a função que cancela a assinatura
const off = on("machine.telemetry", (event) => {
  if (event.data.station === "montagem") console.log(event.data.status);
});

// Publicar: createEvent monta o envelope (schemaVersion, eventId, timestamp, source)
emit(
  createEvent("traceability.piece-scanned", {
    pieceId: "P-0001",
    code: "QR-0001",
    scannedAt: new Date().toISOString(),
    result: "APPROVED",
  }),
);

off();
```

Os tipos do contrato (`Smart40Event`, `MachineTelemetryEvent`, `CommandRequestedEvent`…) são exportados pela mesma entrada.

| Exportação | O que é |
|---|---|
| `on(type, listener)` | Assina um tipo de evento; retorna a função que cancela |
| `emit(event)` | Publica um evento para todos os módulos da página |
| `createEvent(type, data, source?)` | Monta o envelope de um evento (`source` padrão: `"mock"`) |
| `EVENT_TYPES` | Lista de todos os tipos do contrato |
| `EVENT_PREFIX` | `"smart40:"`, prefixo do `CustomEvent` no `window` |
| `connectBroker(url, options?)` | Conecta ao broker (só no App Shell). Veja [Cliente do broker](#cliente-do-broker) |
| `getSafeState()`, `onSafeStateChange(fn)` | Safe State atual e aviso de mudança. Veja [Safe State](#safe-state) |
| `useSafeState()` (em `@ffe-senai/smart40/react`) | O mesmo, como hook React |
| `commandBlockReason(action)` | Por que um comando seria recusado agora, ou `null` |
| `notify(n)`, `dismissNotification(id)` | Avisos para o operador. Veja [Notificações](#notificações) |
| `validateEvent(event)` | Confere os dados de um evento contra o contrato |

A referência completa, gerada do código pelo TypeDoc, sai com `npm run docs` (pasta `docs/`) e é publicada no GitHub Pages a cada push na `main`.

## Cliente do broker

O App Shell chama `connectBroker` **uma vez**. Os módulos nunca abrem conexão: só usam `on` e `emit`.

```ts
import { connectBroker } from "@ffe-senai/smart40";

const broker = connectBroker("wss://smart40-broker.onrender.com?token=unidade1-grupo1");
broker.state; // "CONNECTING" | "CONNECTED" | "DISCONNECTED" | "STALE"
broker.close();
```

| Sentido | O que acontece |
|---|---|
| Broker → bus | Telemetria (`machine.telemetry`, `robot.telemetry`, `traceability.piece-scanned`, `expedition.metrics`) e `command.ack` viram `emit` |
| Bus → broker | `command.requested` emitido por um módulo é enviado ao broker. Sem conexão ou bloqueado pelo [Safe State](#safe-state), volta um `command.ack` `REJECTED` na hora, com o motivo |
| Estado | `connection.state` a cada mudança: `CONNECTING`, `CONNECTED`, `DISCONNECTED` e `STALE` (conexão aberta, sem telemetria há mais de `staleAfterMs`). Leva `lastTelemetryAt` quando já chegou telemetria |

Mensagens descartadas (com `console.warn`, sem derrubar a conexão): JSON inválido, `type` fora do contrato, `schemaVersion` diferente da do pacote, dados que não passam no `validateEvent`, e `command.requested`/`connection.state` vindos do broker (esses dois são da página). Os erros do broker (`{ tipo: "erro" }`) viram [notificação](#notificações).

Reconexão com backoff exponencial: 1 s, 2 s, 4 s… até `maxBackoffMs`. Não reconecta quando o broker fecha com `4001` (token inválido) ou `4002` (outra conexão com o mesmo token assumiu). Chamar `connectBroker` de novo fecha a conexão anterior.

| Opção | Padrão | Uso |
|---|---|---|
| `staleAfterMs` | `3000` | Tempo sem telemetria até `STALE` (6 ciclos de 500 ms) |
| `maxBackoffMs` | `15000` | Teto da espera entre tentativas |
| `settleMs` | `1000` | Tempo de telemetria boa antes de sair do Safe State |

## Safe State

Enquanto não há certeza do estado da planta, a página recusa comandos que a movem. Quem calcula é o `connectBroker`, no App Shell; qualquer módulo lê o mesmo estado.

| Entra quando | Motivo (`code`) | Comandos |
|---|---|---|
| Sem `connectBroker` (ex.: módulo rodando sozinho) | `NO_BROKER` | Todos recusados |
| Conectando, desconectado, ou broker recusou o token (`4001`/`4002`) | `CONNECTING`, `DISCONNECTED`, `AUTH` | Todos recusados |
| Telemetria congelada | `STALE` | Todos recusados |
| Conectado, mas ainda sem telemetria válida | `AWAITING_TELEMETRY` | Só `STOP`, `EMERGENCY_STOP`, `RESET`, `ROBOT_PAUSE` |
| Estação em `EMERGENCY`, `SAFETY_FAULT`, `ALARM`, `UNKNOWN`, `OFFLINE`, com `emergencyActive` ou sem `safetyInterlockOk` | `STATION_UNSAFE` (com `station`) | Só `STOP`, `EMERGENCY_STOP`, `RESET`, `ROBOT_PAUSE` |
| Robô em `FAULT` | `ROBOT_FAULT` | Só `STOP`, `EMERGENCY_STOP`, `RESET`, `ROBOT_PAUSE` |

Sai só com a conexão aberta, telemetria válida recebida depois da (re)conexão, nenhuma condição insegura, e isso mantido por `settleMs`. Ao perder a conexão, os dados das estações são esquecidos: o estado antigo nunca libera comandos.

Os comandos de parada continuam passando com a planta em condição insegura: são eles que a levam a um estado seguro (`RESET` sai da emergência). Payload inválido é descartado, mas não ativa o Safe State: uma mensagem ruim não diz nada sobre a planta, e as válidas seguintes continuam chegando.

```tsx
import { useSafeState } from "@ffe-senai/smart40/react";

function Painel() {
  const safe = useSafeState(); // { active, reasons, stale, since?, frozenAt? }
  return (
    <>
      <button disabled={safe.active}>Iniciar</button>
      {/* stale: valores podem estar desatualizados; frozenAt: horário da última telemetria */}
      <Valor className={safe.stale ? "opacity-50" : undefined} />
    </>
  );
}
```

Sem React: `getSafeState()` e `onSafeStateChange(listener)`. `commandBlockReason(action)` diz se um comando seria recusado agora, para desabilitar o botão antes do clique. O `connectBroker` aplica a mesma regra de qualquer forma.

## Notificações

Canal da página para avisar o operador; não faz parte do contrato da planta. O App Shell mostra cada uma como toast e toca som em `alarm` e `error`.

```ts
import { dismissNotification, notify } from "@ffe-senai/smart40";

notify({ level: "warning", title: "Peça rejeitada", message: "OP1024: cor divergente", source: "traceability" });

// Persistente: fica até ser removida; o mesmo id substitui a anterior
notify({ id: "ihm:porta", level: "alarm", title: "Porta aberta", persistent: true, source: "ihm" });
dismissNotification("ihm:porta");
```

Níveis: `info`, `success`, `warning`, `error`, `alarm`. O Safe State publica as próprias notificações (ids `safe-state:*`), persistentes enquanto a condição durar: "Dados congelados", "Sem conexão com o broker", uma por estação insegura, robô em falha e token recusado.

## ui-kit

Componentes do painel, nas cores de sinalização do tema (`--smart-*`). Demonstração ao vivo, com tema claro e escuro: a página `ui-kit/` do GitHub Pages do pacote (gerada por `npm run docs` a partir de [`examples/ui-kit.html`](examples/ui-kit.html)).

| Componente React | Web Component | Props / atributos | Evento |
|---|---|---|---|
| `StatusLed` | `<smart-led>` | `status` (`ok`, `warning`, `danger`, `off`, `info`), `label`, `blink`, `size` | |
| `IndustrialButton` | `<smart-button>` | `variant` (`neutral`, `start`, `stop`, `reset`, `warning`, `emergency`), `size`, `disabled`, `disabled-reason` | `onPress` / `press` |
| `Gauge` | `<smart-gauge>` | `value`, `min`, `max`, `unit`, `label`, `warning`, `danger`, `decimals`, `stale` | |
| `SelectorSwitch` | `<smart-selector>` | `options` (JSON), `value`, `label`, `disabled` | `onChange` / `change` (valor em `detail`) |
| `DataTable` | `<smart-table>` | `columns`, `rows` (JSON ou propriedade), `caption`, `empty`, `row-key`, `stale` | |

**React** (o grupo já usa React): o CSS é injetado sozinho no `document` ou no shadow root onde o componente monta, inclusive dentro do App Shell.

```tsx
import { IndustrialButton, StatusLed } from "@ffe-senai/smart40/ui-kit";
import { commandBlockReason } from "@ffe-senai/smart40";
import { useSafeState } from "@ffe-senai/smart40/react";

function Comandos() {
  const safe = useSafeState();
  const blocked = commandBlockReason("START", safe);
  return (
    <>
      <StatusLed status={safe.active ? "danger" : "ok"} label={safe.active ? "Safe State" : "Liberado"} />
      <IndustrialButton variant="start" disabled={!!blocked} disabledReason={blocked ?? undefined} onPress={iniciar}>
        Iniciar
      </IndustrialButton>
    </>
  );
}
```

**Web Components** (qualquer framework ou HTML puro): importar registra as tags. O bundle traz o próprio React (cerca de 230 KB minificado).

```html
<script type="module">import "@ffe-senai/smart40/ui-kit/elements";</script>
<smart-gauge value="42" max="100" unit="%" label="Velocidade" warning="70" danger="90"></smart-gauge>
<smart-button variant="stop">Parar</smart-button>
<script>document.querySelector("smart-button").addEventListener("press", () => parar());</script>
```

### Compilador React → Web Component

`defineElement({ tag, component, props, events, slot })` transforma um componente React num Custom Element com Shadow DOM. É assim que as tags acima são geradas, e serve para os grupos publicarem os próprios componentes:

- atributos (kebab-case) e propriedades (camelCase) viram props, convertidas pelo tipo (`string`, `number`, `boolean`, `json`);
- callbacks viram `CustomEvent` (`bubbles` e `composed`, argumento em `detail`);
- `slot: true` passa o conteúdo do elemento como `children`;
- o CSS do kit é adotado no shadow root com uma folha por documento (`adoptedStyleSheets`), e as variáveis do tema atravessam o shadow;
- mover o elemento no DOM (o Dockview faz isso) não desmonta o React;
- só registra a tag se ela ainda não existe: cada módulo do App Shell traz a própria cópia do pacote, e vale a versão de quem registrou primeiro.

## Dev-tools

```ts
import "@ffe-senai/smart40/dev-tools";
```

```html
<smart40-devtools></smart40-devtools>
```

O componente ocupa todo o container que o recebe. Ele tem:

- **Agente simulado:** botão Iniciar/Parar agente (veja abaixo).
- **Disparar evento:** tipo, origem (`mock` ou `gateway`) e os dados em JSON, já preenchidos com um exemplo.
- **Cenários:** operação normal, alarme na máquina, emergência, falha no robô, peça rejeitada, comando simulado e conexão perdida.
- **Log:** todos os eventos que passam pelo bus, inclusive os emitidos pelos módulos, com o JSON de cada um.

É HTML, CSS e JS sem framework e sem dependências, com Shadow DOM. As cores usam as variáveis `--smart-*` do tema do App Shell, quando presentes.

### Agente simulado

Simula a bancada na própria aba, sem o agente local: a telemetria das 4 estações e do robô a cada 500 ms e a resposta aos comandos (`simulation: true` volta SIMULATED; `false` escreve nos CLPs simulados e volta ACCEPTED). Enquanto ele roda, o `connectBroker` usa o agente simulado no lugar do broker, então o indicador de conexão, os dados congelados e o Safe State funcionam igual. Ao parar, a conexão volta ao broker (ou fica DISCONNECTED com `connectBroker(null)`).

```ts
import { startSimulatedAgent, stopSimulatedAgent, isSimulatedAgentRunning } from "@ffe-senai/smart40";
import { useSimulatedAgent } from "@ffe-senai/smart40/react";
```

Só vale para a aba que o iniciou; nada passa pelo broker. Com a bancada real, quem publica é o agente local (Node), que usa o mesmo CLP simulado quando roda com `SIMULAR=true`.

## Publicação

O workflow [`publish.yaml`](.github/workflows/publish.yaml) publica no npm a cada tag de versão:

1. Atualize a versão: `npm version 0.2.0` (cria o commit e a tag `v0.2.0`).
2. Envie: `git push --follow-tags`.

A tag precisa bater com a `version` do `package.json`. Versões de pré-release (`0.2.0-beta.1`) vão para a dist-tag `next`. Uma versão que já está no npm é ignorada.

A publicação usa o [trusted publishing](https://docs.npmjs.com/trusted-publishers) do npm (OIDC do GitHub Actions), sem token guardado no repositório. Configuração no npm, em **`@ffe-senai/smart40` → Settings → Trusted Publisher → GitHub Actions**: organização `ffe-senai`, repositório `smart40`, workflow `publish.yaml`.

## Desenvolvimento

| Script | Uso |
|---|---|
| `npm run check` | Tipagem TypeScript |
| `npm run build` | Gera o `dist/` |
| `npm test` | Build e testes: `connectBroker`, Safe State e validação contra um broker de teste; ui-kit no Chromium (Playwright) |
| `npm run docs` | Referência TypeDoc em `docs/` e a demonstração do ui-kit em `docs/ui-kit/` |
