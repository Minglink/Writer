import { ref } from "vue";

export const pendingCreateBookPresetId = ref<string | null>(null);

export function triggerCreateBookFromLaunchpad(presetId?: string): void {
  pendingCreateBookPresetId.value = presetId ?? null;
  const sidebarBtn = document.querySelector<HTMLButtonElement>(
    '[data-nav-id="create-book"]'
  );
  if (sidebarBtn) {
    sidebarBtn.click();
    return;
  }
  window.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "n",
      ctrlKey: true,
      bubbles: true
    })
  );
}
