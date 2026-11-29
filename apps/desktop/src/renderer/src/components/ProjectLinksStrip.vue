<script setup lang="ts">
import { computed } from "vue";
import { createScopedTranslator } from "../i18n";
import { getProjectLinkItems } from "../utils/projectLinks";
import AppIcon from "./AppIcon.vue";

const props = withDefaults(
  defineProps<{
    variant?: "pills" | "cards" | "compact";
    includeSecondary?: boolean;
  }>(),
  {
    variant: "pills",
    includeSecondary: false
  }
);

const t = createScopedTranslator("foundation");
const items = computed(() => getProjectLinkItems(props.includeSecondary));
</script>

<template>
  <nav
    class="project-links-strip"
    :class="`is-${variant}`"
    :aria-label="t('projectAndCommunity')"
  >
    <a
      v-for="item in items"
      :key="item.id"
      class="project-link-entry"
      :href="item.url"
      target="_blank"
      rel="noopener noreferrer"
      :title="`${item.label} · ${item.url}`"
    >
      <AppIcon :name="item.icon" :size="variant === 'compact' ? 13 : 14" />
      <span class="project-link-copy">
        <strong v-if="variant === 'cards'">{{ item.label }}</strong>
        <span v-else>{{ item.shortLabel }}</span>
        <small v-if="variant !== 'pills'" class="project-link-url">
          {{ item.displayUrl }}
        </small>
      </span>
      <AppIcon
        v-if="variant !== 'pills'"
        class="project-link-external"
        name="external"
        :size="12"
      />
    </a>
  </nav>
</template>

<style scoped>
.project-links-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.project-links-strip.is-pills {
  justify-content: center;
  align-items: center;
}

.project-links-strip.is-compact {
  flex-direction: column;
  gap: 4px;
}

.project-links-strip.is-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 8px;
}

.project-link-entry {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  color: var(--text-secondary);
  text-decoration: none;
  transition:
    background-color 140ms ease,
    border-color 140ms ease,
    color 140ms ease;
}

.is-pills .project-link-entry {
  min-height: 26px;
  padding: 2px 10px;
  border: 1px solid var(--theme-line-soft);
  border-radius: 999px;
  background: var(--surface-raised);
  color: var(--text-tertiary);
  font-size: 0.75rem;
  font-weight: 520;
}

.is-pills .project-link-entry:hover,
.is-pills .project-link-entry:focus-visible {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--theme-line));
  background: var(--surface-hover);
  color: var(--accent);
}

.is-compact .project-link-entry {
  justify-content: flex-start;
  padding: 5px 8px;
  border-radius: 7px;
  font-size: 0.785714rem;
}

.is-compact .project-link-entry:hover,
.is-compact .project-link-entry:focus-visible {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.is-compact .project-link-copy {
  display: grid;
  min-width: 0;
  flex: 1;
  gap: 1px;
}

.is-compact .project-link-copy > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 540;
}

.is-cards .project-link-entry {
  padding: 9px 11px;
  border: 1px solid var(--theme-line-soft);
  border-radius: 9px;
  background: var(--surface-muted);
}

.is-cards .project-link-entry:hover,
.is-cards .project-link-entry:focus-visible {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--theme-line));
  background: var(--surface-hover);
  color: var(--text-primary);
}

.is-cards .project-link-copy {
  display: grid;
  min-width: 0;
  flex: 1;
  gap: 2px;
}

.is-cards .project-link-copy strong {
  overflow: hidden;
  color: var(--text-primary);
  font-size: 0.821429rem;
  font-weight: 590;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.project-link-url {
  overflow: hidden;
  color: var(--text-tertiary);
  font-family: var(--code-font);
  font-size: 0.678571rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.project-link-external {
  flex: 0 0 auto;
  color: var(--text-tertiary);
}

.project-link-entry:hover .project-link-external,
.project-link-entry:focus-visible .project-link-external {
  color: var(--accent);
}
</style>
