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
| Bus → broker | Todo `command.requested` emitido por um módulo é enviado ao broker. Sem conexão, volta um `command.ack` `REJECTED` na hora |
| Estado | `connection.state` a cada mudança: `CONNECTING`, `CONNECTED`, `DISCONNECTED` e `STALE` (conexão aberta, sem telemetria há mais de `staleAfterMs`). Leva `lastTelemetryAt` quando já chegou telemetria |

Mensagens descartadas: JSON inválido, `type` fora do contrato, `schemaVersion` diferente da do pacote, e `command.requested`/`connection.state` vindos do broker (esses dois são da página). Os erros do broker (`{ tipo: "erro" }`) vão para o `console.warn`.

Reconexão com backoff exponencial: 1 s, 2 s, 4 s… até `maxBackoffMs`. Não reconecta quando o broker fecha com `4001` (token inválido) ou `4002` (outra conexão com o mesmo token assumiu). Chamar `connectBroker` de novo fecha a conexão anterior.

| Opção | Padrão | Uso |
|---|---|---|
| `staleAfterMs` | `3000` | Tempo sem telemetria até `STALE` (6 ciclos de 500 ms) |
| `maxBackoffMs` | `15000` | Teto da espera entre tentativas |

## Dev-tools

```ts
import "@ffe-senai/smart40/dev-tools";
```

```html
<smart40-devtools></smart40-devtools>
```

O componente ocupa todo o container que o recebe. Ele tem:

- **Disparar evento:** tipo, origem (`mock` ou `gateway`) e os dados em JSON, já preenchidos com um exemplo.
- **Cenários:** operação normal, alarme na máquina, emergência, falha no robô, peça rejeitada, comando simulado e conexão perdida.
- **Log:** todos os eventos que passam pelo bus, inclusive os emitidos pelos módulos, com o JSON de cada um.

É HTML, CSS e JS sem framework e sem dependências, com Shadow DOM. As cores usam as variáveis `--smart-*` do tema do App Shell, quando presentes.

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
| `npm test` | Build e testes do `connectBroker` contra um broker de teste (Node 22+) |
