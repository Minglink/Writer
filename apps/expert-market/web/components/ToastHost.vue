<script setup lang="ts">
import { useMarketStore } from "../stores/marketStore";

const store = useMarketStore();
</script>

<template>
  <div class="toast-stack" aria-live="polite">
    <div
      v-for="item in store.toasts"
      :key="item.id"
      class="toast-card"
      :class="`is-${item.kind}`"
    >
      {{ item.text }}
    </div>
  </div>
</template>

<style scoped>
.toast-stack {
  position: fixed;
  top: 76px;
  right: 20px;
  z-index: 90;
  display: flex;
  flex-direction: column;
  gap: 8px;
  pointer-events: none;
  max-width: min(380px, calc(100vw - 32px));
}

.toast-card {
  padding: 10px 15px;
  border-radius: 8px;
  background: var(--paper-card);
  border: 1px solid var(--line-border);
  box-shadow: var(--shadow-float);
  font-size: 13.5px;
  color: var(--ink-primary);
}

.toast-card.is-ok {
  border-left: 3px solid var(--jade-ok);
}

.toast-card.is-error {
  border-left: 3px solid var(--cinnabar);
}

.toast-card.is-info {
  border-left: 3px solid var(--ink-secondary);
}
</style>
