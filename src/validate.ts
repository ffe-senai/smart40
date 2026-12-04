import type { Smart40Event } from "./contract.js";
import { STATIONS } from "./contract.js";

/**
 * Validação dos dados (`data`) dos eventos que chegam de fora da página (broker).
 * Retorna `null` se o evento é válido, ou a primeira falha encontrada.
 */

type Check = (data: Record<string, unknown>) => string | null;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isIso = (v: unknown) => isStr(v) && !Number.isNaN(Date.parse(v));
const oneOf =
  <T extends string>(values: readonly T[]) =>
  (v: unknown): v is T =>
    values.includes(v as T);

const MACHINE_STATUS = oneOf([
  "IDLE",
  "RUNNING",
  "ALARM",
  "MAINTENANCE",
  "EMERGENCY",
  "SAFETY_FAULT",
  "UNKNOWN",
  "OFFLINE",
] as const);
const MODE = oneOf(["MANUAL", "AUTOMATIC", "MAINTENANCE"] as const);
const PROGRAM = oneOf(["IDLE", "RUNNING", "PAUSED", "FAULT", "UNKNOWN"] as const);
const GRIPPER = oneOf(["OPEN", "CLOSED", "UNKNOWN"] as const);
const INSPECTION = oneOf(["PENDING", "APPROVED", "REJECTED"] as const);
const ACK = oneOf(["SIMULATED", "ACCEPTED", "REJECTED"] as const);
const STATION = oneOf(STATIONS);

/** Cada regra é [campo, teste, opcional?]. */
type Rule = [field: string, test: (v: unknown) => boolean, optional?: true];
const rules =
  (...list: Rule[]): Check =>
  (data) => {
    for (const [field, test, optional] of list) {
      const value = data[field];
      if (value === undefined && optional) continue;
      if (!test(value)) return `campo "${field}" inválido: ${JSON.stringify(value)}`;
    }
    return null;
  };

const CHECKS: Partial<Record<Smart40Event["type"], Check>> = {
  "machine.telemetry": rules(
    ["station", STATION],
    ["status", MACHINE_STATUS],
    ["mode", MODE],
    ["emergencyActive", (v) => typeof v === "boolean"],
    ["safetyInterlockOk", (v) => typeof v === "boolean"],
    ["cycleTimeMs", isNum, true],
    ["alarmCodes", (v) => Array.isArray(v) && v.every(isStr)],
  ),
  "robot.telemetry": rules(
    ["jointAnglesDeg", (v) => Array.isArray(v) && v.length === 6 && v.every(isNum)],
    ["cartesianMm", (v) => isObj(v) && isNum(v.x) && isNum(v.y) && isNum(v.z)],
    ["gripper", GRIPPER],
    ["speedPercent", (v) => isNum(v) && v >= 0 && v <= 100],
    ["programStatus", PROGRAM],
    ["programName", isStr, true],
  ),
  "traceability.piece-scanned": rules(
    ["pieceId", isStr],
    ["code", isStr],
    ["lotId", isStr, true],
    ["scannedAt", isIso],
    ["result", INSPECTION],
    ["reason", isStr, true],
  ),
  "expedition.metrics": rules(
    ["producedTotal", isNum],
    ["piecesPerMinute", isNum],
    ["outputQueue", isNum],
    ["activeOrders", isNum],
    [
      "pallet",
      (v) =>
        isObj(v) &&
        isNum(v.currentCount) &&
        isNum(v.capacity) &&
        (v.occupiedSlots === undefined || isNum(v.occupiedSlots)),
    ],
  ),
  "command.ack": rules(["commandId", isStr], ["result", ACK], ["message", isStr, true]),
};

/**
 * Confere os dados de um evento recebido do broker contra o contrato.
 * @returns `null` se válido; senão, a descrição do primeiro problema.
 */
export function validateEvent(event: Pick<Smart40Event, "type" | "data" | "timestamp">): string | null {
  if (!isIso(event.timestamp)) return `timestamp inválido: ${JSON.stringify(event.timestamp)}`;
  if (!isObj(event.data)) return "data não é um objeto";
  const check = CHECKS[event.type];
  return check ? check(event.data) : null;
}
