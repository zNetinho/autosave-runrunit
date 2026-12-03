import { ttlFromUi, ttlToUi, type TtlUnit } from "../lib/draft";
import {
  getDraft,
  getRuntimeStatus,
  getSettings,
  removeDraft,
  setSettings,
} from "../lib/storage";

const enabledEl = document.querySelector<HTMLInputElement>("#enabled")!;
const amountEl = document.querySelector<HTMLInputElement>("#amount")!;
const unitEl = document.querySelector<HTMLSelectElement>("#unit")!;
const hintEl = document.querySelector("#ttlHint")!;
const statusEl = document.querySelector("#status")!;
const saveEl = document.querySelector("#save")!;
const savedMsg = document.querySelector<HTMLElement>("#savedMsg")!;
const clearDraftEl = document.querySelector<HTMLButtonElement>("#clearDraft")!;
const copyDraftEl = document.querySelector<HTMLButtonElement>("#copyDraft")!;

let activeTaskId: string | null = null;
let draftText = "";

const handleSetStatus = (message: string, textToCopy = ""): void => {
  statusEl.textContent = message;
  draftText = textToCopy;
  const hasDraft = textToCopy.length > 0;
  copyDraftEl.hidden = !hasDraft;
  clearDraftEl.disabled = !hasDraft || !activeTaskId;
};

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
    activeTaskId = null;
    handleSetStatus("Abra uma task em runrun.it para ativar o composer.");
    return;
  }
  const settings = await getSettings();
  enabledEl.checked = settings.enabled;
  const ui = ttlToUi(settings.ttlMs);
  amountEl.value = String(ui.amount);
  unitEl.value = ui.unit;
  updateHint();

  const status = await getRuntimeStatus();
  activeTaskId = status.taskId;
  const draft = status.taskId ? await getDraft(status.taskId) : null;
  if (!status.taskId) {
    handleSetStatus("Abra uma task em runrun.it para ativar o composer.");
    return;
  }
  if (draft?.text) {
    handleSetStatus(
      `Task ${status.taskId}: ${draft.text.length} caracteres salvos.`,
      draft.text,
    );
    return;
  }
  if (!status.composerFound) {
    handleSetStatus(`Task ${status.taskId}: campo de comentário não encontrado.`);
    return;
  }
  if (status.lastSkip === "vazio") {
    handleSetStatus(`Task ${status.taskId}: composer vazio, nada para salvar.`);
    return;
  }
  handleSetStatus(
    `Task ${status.taskId}: composer encontrado${status.lastSkip ? ` (${status.lastSkip})` : ""}.`,
  );
}

const handleClearDraft = async (): Promise<void> => {
  if (!canUseChromeStorage() || !activeTaskId) {
    return;
  }
  await removeDraft(activeTaskId);
  handleSetStatus(`Task ${activeTaskId}: rascunho limpo.`);
};

const handleCopyDraft = async (): Promise<void> => {
  if (!draftText) {
    return;
  }
  try {
    await navigator.clipboard.writeText(draftText);
    copyDraftEl.textContent = "Copiado";
    window.setTimeout(() => {
      copyDraftEl.textContent = "Copiar";
    }, 1200);
  } catch {
    copyDraftEl.textContent = "Falhou";
    window.setTimeout(() => {
      copyDraftEl.textContent = "Copiar";
    }, 1200);
  }
};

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

clearDraftEl.addEventListener("click", () => {
  void handleClearDraft();
});

copyDraftEl.addEventListener("click", () => {
  void handleCopyDraft();
});

amountEl.addEventListener("input", updateHint);
unitEl.addEventListener("change", updateHint);

void load();
