<script setup lang="ts">
import type {
  AgentTeamCatalogSnapshot,
  CatalogSnapshot,
  MarketplaceSession
} from "@writer/contracts";
import ExpertMarketPanel from "./expert-market/ExpertMarketPanel.vue";

defineProps<{
  initialTab?: "skills" | "teams" | undefined;
  catalogSnapshot?: CatalogSnapshot | null | undefined;
  catalog?: AgentTeamCatalogSnapshot | null | undefined;
  initialSession?: MarketplaceSession | null | undefined;
}>();

const emit = defineEmits<{
  refreshCatalog: [];
  sessionChange: [session: MarketplaceSession];
  catalogChange: [catalog: AgentTeamCatalogSnapshot];
}>();
</script>

<template>
  <ExpertMarketPanel
    :initial-tab="initialTab"
    :catalog="catalog"
    @catalog-change="emit('catalogChange', $event)"
  />
</template>
