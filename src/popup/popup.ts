import { ttlFromUi, ttlToUi, type TtlUnit } from "../lib/draft";
import { getDraft, getRuntimeStatus, getSettings, setSettings } from "../lib/storage";

const enabledEl = document.querySelector<HTMLInputElement>("#enabled")!;
const amountEl = document.querySelector<HTMLInputElement>("#amount")!;
const unitEl = document.querySelector<HTMLSelectElement>("#unit")!;
const hintEl = document.querySelector("#ttlHint")!;
const statusEl = document.querySelector("#status")!;
const saveEl = document.querySelector("#save")!;
const savedMsg = document.querySelector<HTMLElement>("#savedMsg")!;

function currentTtlMs(): number {
  const amount = Number(amountEl.value);
  const unit = unitEl.value as TtlUnit;
  return ttlFromUi(amount, unit);
}

function updateHint(): void {
  const hours = Math.round(currentTtlMs() / (60 * 60 * 1000));
  hintEl.textContent = `TTL efetivo: ${hours} hora(s). Mínimo 1 hora, máximo 30 dias.`;
}

function canUseChromeStorage(): boolean {
  return typeof chrome !== "undefined" && Boolean(chrome.storage?.local);
}

async function load(): Promise<void> {
  if (!canUseChromeStorage()) {
    updateHint();
    statusEl.textContent = "Abra uma task em runrun.it para ativar o composer.";
    return;
  }
  const settings = await getSettings();
  enabledEl.checked = settings.enabled;
  const ui = ttlToUi(settings.ttlMs);
  amountEl.value = String(ui.amount);
  unitEl.value = ui.unit;
  updateHint();

  const status = await getRuntimeStatus();
  const draft = status.taskId ? await getDraft(status.taskId) : null;
  if (!status.taskId) {
    statusEl.textContent = "Abra uma task em runrun.it para ativar o composer.";
  } else if (draft?.text) {
    statusEl.textContent = `Task ${status.taskId}: ${draft.text.length} caracteres salvos.`;
  } else if (!status.composerFound) {
    statusEl.textContent = `Task ${status.taskId}: campo de comentário não encontrado.`;
  } else if (status.lastSkip === "vazio") {
    statusEl.textContent = `Task ${status.taskId}: composer vazio, nada para salvar.`;
  } else {
    statusEl.textContent = `Task ${status.taskId}: composer encontrado${status.lastSkip ? ` (${status.lastSkip})` : ""}.`;
  }
}

saveEl.addEventListener("click", async () => {
  if (!canUseChromeStorage()) {
    savedMsg.hidden = false;
    updateHint();
    return;
  }
  await setSettings({
    enabled: enabledEl.checked,
    ttlMs: currentTtlMs(),
  });
  savedMsg.hidden = false;
  updateHint();
});

amountEl.addEventListener("input", updateHint);
unitEl.addEventListener("change", updateHint);

void load();
