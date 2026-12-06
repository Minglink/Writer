<script setup lang="ts">
import { computed } from "vue";
import type { ImitationOverlapReport } from "@writer/shared";
import { iwText } from "./messages";

const props = defineProps<{
  content: string;
  report: ImitationOverlapReport;
}>();

interface Segment {
  text: string;
  overlap?: {
    referenceExcerpt: string;
    length: number;
  };
}

const segments = computed<Segment[]>(() => {
  const raw = props.content;
  if (!raw || props.report.matches.length === 0) {
    return [{ text: raw }];
  }
  const ordered = [...props.report.matches].sort(
    (a, b) => a.generatedStart - b.generatedStart
  );
  const result: Segment[] = [];
  let cursor = 0;
  for (const match of ordered) {
    if (match.generatedStart < cursor) continue;
    if (match.generatedStart > cursor) {
      result.push({ text: raw.slice(cursor, match.generatedStart) });
    }
    result.push({
      text: raw.slice(match.generatedStart, match.generatedEnd),
      overlap: {
        referenceExcerpt: match.referenceExcerpt,
        length: match.length
      }
    });
    cursor = match.generatedEnd;
  }
  if (cursor < raw.length) {
    result.push({ text: raw.slice(cursor) });
  }
  return result;
});
</script>

<template>
  <div class="iw-preview-prose">
    <template v-for="(seg, idx) in segments" :key="idx">
      <mark
        v-if="seg.overlap"
        class="iw-overlap-mark"
        :title="`${iwText('overlapTooltipPrefix')} ${seg.overlap.length} ${iwText('overlapTooltipMid')}${seg.overlap.referenceExcerpt}`"
        >{{ seg.text }}</mark
      >
      <template v-else>{{ seg.text }}</template>
    </template>
  </div>
</template>
