<script setup lang="ts">
import { genreLabel } from "./catalogLabels";
import { createScopedTranslator, locale } from "../i18n";
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch
} from "vue";
import {
  ACADEMIC_BOOK_SUBTYPES,
  ACADEMIC_CITATION_STYLES,
  DEFAULT_ACADEMIC_FRAMEWORK_STAGES,
  LONG_BOOK_GENRE_CHANNELS,
  MYSTERY_BOOK_GENRES,
  SCRIPT_BOOK_GENRES,
  SHORT_BOOK_GENRE_CHANNELS,
  WEB_NOVEL_CHANNEL_TROPES,
  LongBookGenreSchema,
  MysteryBookGenreSchema,
  ScriptBookGenreSchema,
  ShortBookGenreSchema,
  getAcademicSubtypePreset,
  resolveLongBookFrameworkPreset,
  type AcademicBookSubtype,
  type AcademicCitationStyle,
  type BookGenreChannel,
  type LongWebNovelPacingMode,
  type ShortWebNovelPacingMode
} from "@writer/contracts/renderer";
import type {
  LinkedMaterialIdsByKind,
  LinkedSkillIdsByKind,
  MaterialLibrary,
  MaterialLibraryGroup,
  MysteryNarrativePerson,
  SkillLibrary,
  SkillLibraryGroup
} from "@writer/contracts";
import { mysteryLabels } from "../features/mystery/mysterySharedLabels";
import { uiMessage } from "../ui-feedback";
import {
  longCraftT,
  resolveShortWebNovelBlueprint,
  resolveWebNovelGenreBlueprint
} from "../data/longWebNovelCraft";
import BookAgentTeamBindings from "./BookAgentTeamBindings.vue";
import BookLibraryBindings from "./BookLibraryBindings.vue";
import PopupSelect, { type PopupSelectValue } from "./PopupSelect.vue";
import {
  academicCitationStyleDescription,
  academicSubtypeDescription,
  academicT
} from "./academic/academicLabels";
import {
  academicCitationStyleLabel,
  academicFrameworkStageLabel,
  academicSubtypeLabel
} from "./academic/academicTreeLabels";
import type { CreateCreativeBookPayload } from "./WorkspaceDialogLayer.types";
import { useImitationWritingStore } from "../extras/imitation-writing/store";
import { pendingCreateBookPresetId } from "../stores/createBookLaunchIntent";

const t = createScopedTranslator("components.createBookDialog");

const props = withDefaults(
  defineProps<{
    open: boolean;
    materials?: readonly MaterialLibrary[];
    materialGroups?: readonly MaterialLibraryGroup[];
    skills?: readonly SkillLibrary[];
    skillGroups?: readonly SkillLibraryGroup[];
    loading?: boolean;
    submitting?: boolean;
  }>(),
  {
    materials: () => [],
    materialGroups: () => [],
    skills: () => [],
    skillGroups: () => [],
    loading: false,
    submitting: false
  }
);

const emit = defineEmits<{
  close: [];
  submit: [payload: CreateCreativeBookPayload];
  openImitationWorkshop: [];
}>();

interface StarterPresetPack {
  id: string;
  label: string;
  desc: string;
  workspaceType: "short" | "long";
  channel: BookGenreChannel;
  genre: string;
  longPacing?: LongWebNovelPacingMode;
  shortPacing?: ShortWebNovelPacingMode;
  tropes: string[];
}

const starterPresetHeading = computed(() =>
  locale.value.startsWith("en") ? "Quick-Start Templates" : "新手快速开书预设"
);

const starterPresets = computed<readonly StarterPresetPack[]>(() => {
  const en = locale.value.startsWith("en");
  return [
    {
      id: "fanqie-male-fast",
      label: en ? "Fast Male Fantasy / System" : "番茄快节奏男频爽文",
      desc: en
        ? "Long-form · Fast hooks & payoff every chapter"
        : "长篇 · 男频玄幻/系统流 · 高频打脸与断章钩子",
      workspaceType: "long",
      channel: "male",
      genre: LONG_BOOK_GENRE_CHANNELS.male[0],
      longPacing: "fanqie",
      tropes: WEB_NOVEL_CHANNEL_TROPES.male.slice(0, 2).map((x) => x.tag)
    },
    {
      id: "jinjiang-female-romance",
      label: en ? "Emotional Female Romance" : "晋江情感拉扯女频",
      desc: en
        ? "Long-form · Character tension & emotional arc"
        : "长篇 · 女频人设情感 · 强拉扯与细腻人物弧光",
      workspaceType: "long",
      channel: "female",
      genre: LONG_BOOK_GENRE_CHANNELS.female[0],
      longPacing: "jinjiang",
      tropes: WEB_NOVEL_CHANNEL_TROPES.female.slice(0, 2).map((x) => x.tag)
    },
    {
      id: "viral-short-twist",
      label: en ? "High-Twist Viral Short" : "爆款强反转短篇",
      desc: en
        ? "Short story · Opening hook & sharp reversal"
        : "短篇 · 开篇直入冲突 · 高密度爽感与结尾反转",
      workspaceType: "short",
      channel: "female",
      genre: SHORT_BOOK_GENRE_CHANNELS.female[0],
      shortPacing: "viral_short",
      tropes: []
    },
    {
      id: "comedy-brainhole",
      label: en ? "Anti-Trope Comedy Brainhole" : "反套路沙雕脑洞长篇",
      desc: en
        ? "Long-form · Comedic contrast & misunderstanding"
        : "长篇 · 迪化反差搞笑 · 轻松快节奏不压抑",
      workspaceType: "long",
      channel: "male",
      genre:
        LONG_BOOK_GENRE_CHANNELS.male.find((g) => g.includes("脑洞")) ??
        LONG_BOOK_GENRE_CHANNELS.male[0],
      longPacing: "fanqie",
      tropes: WEB_NOVEL_CHANNEL_TROPES.male.slice(0, 3).map((x) => x.tag)
    }
  ];
});

const activeStarterPresetId = ref<string | null>(null);

async function applyStarterPreset(preset: StarterPresetPack): Promise<void> {
  activeStarterPresetId.value = preset.id;
  workspaceType.value = preset.workspaceType;
  await nextTick();
  genreChannel.value = preset.channel;
  await nextTick();
  genre.value = preset.genre;
  await nextTick();
  if (preset.longPacing) {
    longPacingMode.value = preset.longPacing;
    pacingManuallyOverridden.value = true;
  }
  if (preset.shortPacing) {
    shortPacingMode.value = preset.shortPacing;
  }
  selectedTropes.value = preset.tropes.filter((tag) =>
    ALLOWED_TROPES_BY_CHANNEL[preset.channel].has(tag)
  );
  void nextTick(() => titleInput.value?.focus());
}

const imitationShortcutLabel = computed(() =>
  locale.value.startsWith("en")
    ? "Adapt from reference in Imitation Studio →"
    : "从参考范文仿写开书 →"
);

function openImitationShortcut(): void {
  const store = useImitationWritingStore();
  store.track = workspaceType.value === "long" ? "long" : "short";
  emit("openImitationWorkshop");
}

const title = ref("");
const workspaceType = ref<"short" | "script" | "long" | "academic" | "mystery">(
  "long"
);
const ALLOWED_TROPES_BY_CHANNEL: Record<
  BookGenreChannel,
  ReadonlySet<string>
> = {
  male: new Set(WEB_NOVEL_CHANNEL_TROPES.male.map((item) => item.tag)),
  female: new Set(WEB_NOVEL_CHANNEL_TROPES.female.map((item) => item.tag))
};

function defaultLongPacingFor(
  targetGenre: string,
  channel: BookGenreChannel
): LongWebNovelPacingMode {
  const preset = resolveLongBookFrameworkPreset(targetGenre);
  if (channel === "female" && preset.defaultPacing === "qidian") {
    return "jinjiang";
  }
  return preset.defaultPacing;
}

const genreChannel = ref<BookGenreChannel>("male");
const genre = ref<string>(LONG_BOOK_GENRE_CHANNELS.male[0]);
const longPacingMode = ref<LongWebNovelPacingMode>(
  defaultLongPacingFor(LONG_BOOK_GENRE_CHANNELS.male[0], "male")
);
const pacingManuallyOverridden = ref(false);
const shortPacingMode = ref<ShortWebNovelPacingMode>("viral_short");
const selectedTropes = ref<string[]>([]);
const selectedTropeSet = computed(() => new Set(selectedTropes.value));
const longGenreBlueprint = computed(() =>
  resolveWebNovelGenreBlueprint(genre.value)
);
const shortGenreBlueprint = computed(() =>
  resolveShortWebNovelBlueprint(genre.value)
);
const longGenreFrameworkSummary = computed(() =>
  resolveLongBookFrameworkPreset(genre.value)
    .worldCategories.map(([, label]) => label)
    .join(" · ")
);
const tropeOptions = computed(
  () => WEB_NOVEL_CHANNEL_TROPES[genreChannel.value]
);
const longPacingOptions = computed(
  (): readonly {
    value: LongWebNovelPacingMode;
    label: string;
    description: string;
  }[] => [
    {
      value: "fanqie",
      label: t("pacingFanqie"),
      description: t("pacingFanqieDesc")
    },
    {
      value: "qidian",
      label: t("pacingQidian"),
      description: t("pacingQidianDesc")
    },
    {
      value: "jinjiang",
      label: t("pacingJinjiang"),
      description: t("pacingJinjiangDesc")
    }
  ]
);
const shortPacingOptions = computed(
  (): readonly {
    value: ShortWebNovelPacingMode;
    label: string;
    description: string;
  }[] => [
    {
      value: "viral_short",
      label: t("pacingViralShort"),
      description: t("pacingViralShortDesc")
    },
    {
      value: "refined_short",
      label: t("pacingRefinedShort"),
      description: t("pacingRefinedShortDesc")
    }
  ]
);
const positioningSummary = computed(() => {
  const channelText =
    genreChannel.value === "male" ? t("channelMale") : t("channelFemale");
  const pacingText =
    workspaceType.value === "long"
      ? (longPacingOptions.value.find(
          (item) => item.value === longPacingMode.value
        )?.label ?? "")
      : (shortPacingOptions.value.find(
          (item) => item.value === shortPacingMode.value
        )?.label ?? "");
  const parts = [channelText, genreLabel(genre.value), pacingText].filter(
    Boolean
  );
  if (selectedTropes.value.length > 0) {
    parts.push(selectedTropes.value.join(" + "));
  }
  return parts.join(" · ");
});

function selectLongPacingMode(mode: LongWebNovelPacingMode): void {
  longPacingMode.value = mode;
  pacingManuallyOverridden.value = true;
}

function toggleTrope(tag: string): void {
  if (selectedTropeSet.value.has(tag)) {
    selectedTropes.value = selectedTropes.value.filter((item) => item !== tag);
    return;
  }
  if (selectedTropes.value.length >= 6) {
    uiMessage.warning(t("tropeLimitReached"));
    return;
  }
  selectedTropes.value = [...selectedTropes.value, tag];
}
const academicSubtype = ref<AcademicBookSubtype>("empirical_paper");
const academicCitationStyle = ref<AcademicCitationStyle>(
  getAcademicSubtypePreset("empirical_paper").defaultCitationStyle
);
const academicStageIds = ref<string[]>([
  ...getAcademicSubtypePreset("empirical_paper").enabledStageIds
]);
const mysteryPlayerCount = ref(6);
const mysteryActCountTarget = ref(4);
const mysteryNarrativePerson = ref<MysteryNarrativePerson>("second");
const mysteryNarrativeOptions = computed(() => [
  { value: "second", label: mysteryLabels("secondPerson") },
  { value: "first", label: mysteryLabels("firstPerson") }
]);
const workspaceTypeOptions = [
  {
    value: "short",
    get label() {
      return t("shortStory");
    },
    get description() {
      return t("charactersPlotIntroductionOutlineAndManuscript");
    }
  },
  {
    value: "script",
    get label() {
      return t("screenplay");
    },
    get description() {
      return t("charactersPlotOutlineAndEpisodeManuscripts");
    }
  },
  {
    value: "long",
    get label() {
      return t("novel");
    },
    get description() {
      return t("worldbuildingCharactersPlotManuscriptAndContinuity");
    }
  },
  {
    value: "academic",
    get label() {
      return academicT("academicWriting");
    },
    get description() {
      return academicT("academicWritingDesc");
    }
  },
  {
    value: "mystery",
    get label() {
      return mysteryLabels("murderMystery");
    },
    get description() {
      return mysteryLabels("mysteryTypeDescription");
    }
  }
] as const;
const academicCitationOptions = computed(() =>
  ACADEMIC_CITATION_STYLES.map((style) => ({
    value: style,
    label: academicCitationStyleLabel(style),
    description: academicCitationStyleDescription(style)
  }))
);
const showGenreChannelSwitch = computed(
  () => workspaceType.value === "long" || workspaceType.value === "short"
);
const genreOptions = computed<readonly string[]>(() =>
  workspaceType.value === "long"
    ? LONG_BOOK_GENRE_CHANNELS[genreChannel.value]
    : workspaceType.value === "mystery"
      ? MYSTERY_BOOK_GENRES
      : workspaceType.value === "script"
        ? SCRIPT_BOOK_GENRES
        : SHORT_BOOK_GENRE_CHANNELS[genreChannel.value]
);
const titleInput = ref<HTMLInputElement | null>(null);
const bindings = ref<{
  linkedMaterialIdsByKind: LinkedMaterialIdsByKind;
  linkedSkillIdsByKind: LinkedSkillIdsByKind;
  linkedMaterialIds: string[];
  linkedSkillIds: string[];
}>();
const agentTeamIds = ref<string[]>([]);
function workspaceTypeLabel(): string {
  return (
    workspaceTypeOptions.find((option) => option.value === workspaceType.value)
      ?.label ?? t("shortStory")
  );
}

function applyAcademicSubtypePreset(subtype: AcademicBookSubtype): void {
  const preset = getAcademicSubtypePreset(subtype);
  academicSubtype.value = subtype;
  academicCitationStyle.value = preset.defaultCitationStyle;
  academicStageIds.value = [...preset.enabledStageIds];
}

function selectAcademicCitationStyle(value: PopupSelectValue): void {
  if (ACADEMIC_CITATION_STYLES.includes(value as AcademicCitationStyle)) {
    academicCitationStyle.value = value as AcademicCitationStyle;
  }
}

function selectMysteryNarrativePerson(value: PopupSelectValue): void {
  if (value === "first" || value === "second") {
    mysteryNarrativePerson.value = value;
  }
}

function toggleAcademicStage(stageId: string, checked: boolean): void {
  const current = new Set(academicStageIds.value);
  if (checked) {
    current.add(stageId);
  } else {
    if (current.size <= 1) {
      uiMessage.warning(academicT("keepAtLeastOneFrameworkStage"));
      return;
    }
    current.delete(stageId);
  }
  academicStageIds.value = DEFAULT_ACADEMIC_FRAMEWORK_STAGES.map(
    (stage) => stage.id
  ).filter((id) => current.has(id));
}

function resetDraft(): void {
  title.value = "";
  workspaceType.value = "long";
  genreChannel.value = "male";
  genre.value = LONG_BOOK_GENRE_CHANNELS.male[0];
  pacingManuallyOverridden.value = false;
  longPacingMode.value = defaultLongPacingFor(genre.value, "male");
  shortPacingMode.value = "viral_short";
  selectedTropes.value = [];
  applyAcademicSubtypePreset("empirical_paper");
  mysteryPlayerCount.value = 6;
  mysteryActCountTarget.value = 4;
  mysteryNarrativePerson.value = "second";
  bindings.value = undefined;
  agentTeamIds.value = [];
}

const titleError = ref("");

function requestClose(): void {
  if (!props.submitting) emit("close");
}

function submit(): void {
  const normalizedTitle = title.value.trim();
  if (!normalizedTitle) {
    titleError.value = t("enterABookTitle");
    titleInput.value?.scrollIntoView({ block: "center", behavior: "smooth" });
    titleInput.value?.focus();
    return;
  }
  titleError.value = "";
  const linkedMaterialIdsByKind = bindings.value?.linkedMaterialIdsByKind;
  const linkedSkillIdsByKind = bindings.value?.linkedSkillIdsByKind;
  const teamChoice = agentTeamIds.value.length
    ? { linkedAgentTeamIds: agentTeamIds.value }
    : {};
  if (workspaceType.value === "academic") {
    if (!academicStageIds.value.length) {
      uiMessage.warning(academicT("keepAtLeastOneFrameworkStage"));
      return;
    }
    emit("submit", {
      workspaceType: "academic",
      title: normalizedTitle,
      subtype: academicSubtype.value,
      citationStyle: academicCitationStyle.value,
      defaultFrameworkStageIds: [...academicStageIds.value],
      linkedMaterialIds: bindings.value?.linkedMaterialIds ?? [],
      linkedSkillIds: bindings.value?.linkedSkillIds ?? [],
      ...teamChoice
    });
    return;
  }
  if (workspaceType.value === "long") {
    if (Array.from(normalizedTitle).length > 256) {
      uiMessage.warning(t("novelTitlesCannotExceed256Characters"));
      titleInput.value?.focus();
      return;
    }
    emit("submit", {
      workspaceType: "long",
      title: normalizedTitle,
      genre: LongBookGenreSchema.parse(genre.value),
      pacingMode: longPacingMode.value,
      ...(selectedTropes.value.length > 0
        ? { tropes: [...selectedTropes.value] }
        : {}),
      linkedMaterialIdsByKind,
      linkedSkillIdsByKind,
      ...teamChoice
    });
    return;
  }
  if (workspaceType.value === "mystery") {
    const linkedMaterialIds = bindings.value?.linkedMaterialIds ?? [
      ...new Set(Object.values(linkedMaterialIdsByKind ?? {}).flat())
    ];
    const linkedSkillIds = bindings.value?.linkedSkillIds ?? [
      ...new Set(Object.values(linkedSkillIdsByKind ?? {}).flat())
    ];
    emit("submit", {
      workspaceType: "mystery",
      title: normalizedTitle,
      genre: MysteryBookGenreSchema.parse(genre.value),
      boardSpec: {
        playerCount: Math.min(
          16,
          Math.max(2, Math.round(mysteryPlayerCount.value || 6))
        ),
        actCountTarget: Math.min(
          12,
          Math.max(1, Math.round(mysteryActCountTarget.value || 4))
        ),
        narrativePerson: mysteryNarrativePerson.value
      },
      linkedMaterialIds,
      linkedSkillIds,
      ...teamChoice
    });
    return;
  }
  if (workspaceType.value === "script") {
    emit("submit", {
      workspaceType: "script",
      title: normalizedTitle,
      genre: ScriptBookGenreSchema.parse(genre.value),
      linkedMaterialIdsByKind,
      linkedSkillIdsByKind,
      ...teamChoice
    });
    return;
  }
  emit("submit", {
    workspaceType: "short",
    title: normalizedTitle,
    genre: ShortBookGenreSchema.parse(genre.value),
    pacingMode: shortPacingMode.value,
    ...(selectedTropes.value.length > 0
      ? { tropes: [...selectedTropes.value] }
      : {}),
    linkedMaterialIdsByKind,
    linkedSkillIdsByKind,
    ...teamChoice
  });
}

function handleKeydown(event: KeyboardEvent): void {
  if (props.open && event.key === "Escape") requestClose();
}

let previouslyFocusedElement: HTMLElement | null = null;
const backdropPointerStarted = ref(false);

function handleBackdropPointerDown(event: PointerEvent): void {
  backdropPointerStarted.value = event.target === event.currentTarget;
}

function handleBackdropClick(event: MouseEvent): void {
  if (backdropPointerStarted.value && event.target === event.currentTarget) {
    requestClose();
  }
  backdropPointerStarted.value = false;
}

watch(
  () => props.open,
  (open, wasOpen) => {
    if (open) {
      previouslyFocusedElement =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      resetDraft();
      const requestedPresetId = pendingCreateBookPresetId.value;
      pendingCreateBookPresetId.value = null;
      if (requestedPresetId) {
        const matched = starterPresets.value.find(
          (item) => item.id === requestedPresetId
        );
        if (matched) void applyStarterPreset(matched);
      } else {
        activeStarterPresetId.value = null;
      }
      void nextTick(() => titleInput.value?.focus());
    } else if (wasOpen) {
      const target = previouslyFocusedElement;
      previouslyFocusedElement = null;
      if (target && target.isConnected) {
        void nextTick(() => target.focus());
      }
    }
  },
  { immediate: true }
);

watch(workspaceType, () => {
  pacingManuallyOverridden.value = false;
  genre.value = genreOptions.value[0] ?? "世情";
  if (workspaceType.value === "long") {
    longPacingMode.value = defaultLongPacingFor(
      genre.value,
      genreChannel.value
    );
  }
  selectedTropes.value = [];
  bindings.value = undefined;
  agentTeamIds.value = [];
});

watch(genreChannel, (channel) => {
  if (!genreOptions.value.includes(genre.value)) {
    genre.value = genreOptions.value[0] ?? "其他";
  }
  const allowedTags = ALLOWED_TROPES_BY_CHANNEL[channel];
  selectedTropes.value = selectedTropes.value.filter((tag) =>
    allowedTags.has(tag)
  );
  if (workspaceType.value === "long" && !pacingManuallyOverridden.value) {
    longPacingMode.value = defaultLongPacingFor(genre.value, channel);
  }
});

watch(genre, (nextGenre) => {
  if (workspaceType.value === "long" && !pacingManuallyOverridden.value) {
    longPacingMode.value = defaultLongPacingFor(nextGenre, genreChannel.value);
  }
});

function restorePreviousFocus(): void {
  const target = previouslyFocusedElement;
  previouslyFocusedElement = null;
  if (target && target.isConnected) {
    requestAnimationFrame(() => {
      if (target.isConnected) target.focus();
    });
  }
}

onMounted(() => document.addEventListener("keydown", handleKeydown));
onBeforeUnmount(() => {
  document.removeEventListener("keydown", handleKeydown);
  restorePreviousFocus();
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="dialog-backdrop"
      @pointerdown="handleBackdropPointerDown"
      @click="handleBackdropClick"
    >
      <section
        class="workspace-dialog create-short-book-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-book-title"
        @pointerdown.stop
      >
        <header>
          <div>
            <span class="dialog-eyebrow">{{
              t("workspaceMessage", {
                arg0: workspaceTypeLabel() ?? ""
              })
            }}</span>
            <h2 id="create-book-title">
              {{
                t("newMessage", {
                  arg0:
                    (workspaceType === "academic"
                      ? academicT("academicBookNoun")
                      : workspaceType === "long"
                        ? t("novelLabel")
                        : workspaceType === "mystery"
                          ? mysteryLabels("murderMystery")
                          : workspaceType === "script"
                            ? t("screenplay")
                            : t("shortStoryLabel")) ?? ""
                })
              }}
            </h2>
          </div>
          <button
            class="dialog-close"
            type="button"
            :aria-label="t('close')"
            :disabled="submitting"
            @click="requestClose"
          >
            ×
          </button>
        </header>

        <form
          class="dialog-content create-short-book-form"
          @submit.prevent="submit"
        >
          <section class="create-short-book-basics">
            <div class="create-section-head-row">
              <h3>{{ starterPresetHeading }}</h3>
              <button
                type="button"
                class="dialog-secondary-button create-imitation-shortcut"
                :disabled="submitting"
                @click="openImitationShortcut"
              >
                {{ imitationShortcutLabel }}
              </button>
            </div>
            <div
              class="create-short-binding-modes create-workspace-type-options is-four-col"
            >
              <button
                v-for="preset in starterPresets"
                :key="preset.id"
                class="create-workspace-type-tab"
                :class="{ 'is-selected': activeStarterPresetId === preset.id }"
                type="button"
                :disabled="submitting"
                @click="applyStarterPreset(preset)"
              >
                <span>
                  <strong>{{ preset.label }}</strong>
                  <small>{{ preset.desc }}</small>
                </span>
              </button>
            </div>
          </section>

          <section
            class="create-short-book-basics"
            aria-labelledby="create-workspace-type-heading"
          >
            <h3 id="create-workspace-type-heading">
              {{ t("writingType") }}
            </h3>
            <div
              class="create-short-binding-modes create-workspace-type-options"
              role="tablist"
              :aria-label="t('writingType')"
            >
              <button
                v-for="option in workspaceTypeOptions"
                :key="option.value"
                class="create-workspace-type-tab"
                :class="{ 'is-selected': workspaceType === option.value }"
                type="button"
                role="tab"
                :aria-selected="workspaceType === option.value"
                :tabindex="workspaceType === option.value ? 0 : -1"
                :disabled="submitting"
                @click="workspaceType = option.value"
              >
                <span
                  ><strong>{{ option.label }}</strong
                  ><small>{{ option.description }}</small></span
                >
              </button>
            </div>
          </section>

          <section
            class="create-short-book-basics"
            aria-labelledby="create-short-basics-heading"
          >
            <h3 id="create-short-basics-heading">
              {{ t("bookInformation") }}
            </h3>
            <label class="create-short-book-field">
              <span>{{ t("bookTitle") }}</span>
              <input
                ref="titleInput"
                v-model="title"
                type="text"
                :aria-invalid="Boolean(titleError)"
                :class="{ 'is-invalid': Boolean(titleError) }"
                :maxlength="
                  workspaceType === 'long'
                    ? 256
                    : workspaceType === 'academic'
                      ? 120
                      : 80
                "
                autocomplete="off"
                :placeholder="
                  workspaceType === 'academic'
                    ? academicT('academicTitlePlaceholder')
                    : workspaceType === 'long'
                      ? t('enterANovelTitle')
                      : workspaceType === 'mystery'
                        ? mysteryLabels('enterMysteryTitle')
                        : t('enterABookTitle')
                "
                :disabled="submitting"
                @input="titleError = ''"
              />
              <small
                v-if="titleError"
                class="create-book-field-error"
                role="alert"
              >
                {{ titleError }}
              </small>
            </label>

            <template v-if="workspaceType === 'academic'">
              <fieldset class="create-short-genre-field">
                <legend>{{ academicT("subtypeLabel") }}</legend>
                <div class="academic-subtype-grid">
                  <button
                    v-for="option in ACADEMIC_BOOK_SUBTYPES"
                    :key="option"
                    type="button"
                    class="academic-subtype-card"
                    :class="{ 'is-selected': academicSubtype === option }"
                    :disabled="submitting"
                    @click="applyAcademicSubtypePreset(option)"
                  >
                    <strong>{{ academicSubtypeLabel(option) }}</strong>
                    <small>{{ academicSubtypeDescription(option) }}</small>
                  </button>
                </div>
              </fieldset>

              <label class="create-short-book-field">
                <span>{{ academicT("citationStyleLabel") }}</span>
                <PopupSelect
                  :model-value="academicCitationStyle"
                  :options="academicCitationOptions"
                  :accessible-label="academicT('citationStyleLabel')"
                  :disabled="submitting"
                  :menu-z-index="2300"
                  @update:model-value="selectAcademicCitationStyle"
                />
                <small class="academic-create-hint">
                  {{ academicCitationStyleDescription(academicCitationStyle) }}
                </small>
              </label>

              <fieldset class="create-short-genre-field">
                <legend>{{ academicT("frameworkStagesEnabledLabel") }}</legend>
                <div class="academic-stage-checks">
                  <label
                    v-for="stage in DEFAULT_ACADEMIC_FRAMEWORK_STAGES"
                    :key="stage.id"
                    class="academic-stage-check"
                  >
                    <input
                      type="checkbox"
                      :checked="academicStageIds.includes(stage.id)"
                      :disabled="submitting"
                      @change="
                        toggleAcademicStage(
                          stage.id,
                          ($event.target as HTMLInputElement).checked
                        )
                      "
                    />
                    <span>{{ academicFrameworkStageLabel(stage) }}</span>
                  </label>
                </div>
              </fieldset>
            </template>

            <fieldset
              v-else
              class="create-short-genre-field"
              aria-labelledby="create-book-genre-heading"
            >
              <div class="create-book-genre-header">
                <span
                  id="create-book-genre-heading"
                  class="create-book-genre-legend"
                >
                  {{
                    workspaceType === "long"
                      ? t("novelGenre")
                      : workspaceType === "mystery"
                        ? mysteryLabels("mysteryGenre")
                        : t("valueCategory", {
                            arg0:
                              workspaceType === "script"
                                ? t("screenplay")
                                : t("shortStory")
                          })
                  }}
                </span>
                <div
                  v-if="showGenreChannelSwitch"
                  class="create-book-channel-switch"
                  role="radiogroup"
                  :aria-label="t('genreChannel')"
                >
                  <label
                    class="create-book-channel-option"
                    :class="{ 'is-selected': genreChannel === 'male' }"
                  >
                    <input
                      v-model="genreChannel"
                      type="radio"
                      name="bookGenreChannel"
                      value="male"
                      :disabled="submitting"
                    />
                    <span>{{ t("channelMale") }}</span>
                  </label>
                  <label
                    class="create-book-channel-option"
                    :class="{ 'is-selected': genreChannel === 'female' }"
                  >
                    <input
                      v-model="genreChannel"
                      type="radio"
                      name="bookGenreChannel"
                      value="female"
                      :disabled="submitting"
                    />
                    <span>{{ t("channelFemale") }}</span>
                  </label>
                </div>
              </div>
              <div class="create-short-genre-options">
                <label
                  v-for="option in genreOptions"
                  :key="option"
                  class="create-short-genre-option"
                  :class="{ 'is-selected': genre === option }"
                >
                  <input
                    v-model="genre"
                    type="radio"
                    name="shortBookGenre"
                    :value="option"
                    :disabled="submitting"
                  />
                  <span>{{ genreLabel(option) }}</span>
                </label>
              </div>
            </fieldset>

            <fieldset
              v-if="workspaceType === 'long' || workspaceType === 'short'"
              class="create-short-genre-field"
              aria-labelledby="create-book-pacing-heading"
            >
              <span
                id="create-book-pacing-heading"
                class="create-book-genre-legend"
              >
                {{
                  workspaceType === "short"
                    ? t("shortPacingStyle")
                    : t("pacingStyle")
                }}
              </span>
              <div
                v-if="workspaceType === 'long'"
                class="create-book-pacing-grid"
              >
                <button
                  v-for="option in longPacingOptions"
                  :key="option.value"
                  type="button"
                  class="create-book-pacing-card"
                  :class="{ 'is-selected': longPacingMode === option.value }"
                  :disabled="submitting"
                  @click="selectLongPacingMode(option.value)"
                >
                  <strong>{{ option.label }}</strong>
                  <small>{{ option.description }}</small>
                </button>
              </div>
              <div v-else class="create-book-pacing-grid is-two-col">
                <button
                  v-for="option in shortPacingOptions"
                  :key="option.value"
                  type="button"
                  class="create-book-pacing-card"
                  :class="{ 'is-selected': shortPacingMode === option.value }"
                  :disabled="submitting"
                  @click="shortPacingMode = option.value"
                >
                  <strong>{{ option.label }}</strong>
                  <small>{{ option.description }}</small>
                </button>
              </div>
            </fieldset>

            <fieldset
              v-if="workspaceType === 'long' || workspaceType === 'short'"
              class="create-short-genre-field"
              aria-labelledby="create-book-tropes-heading"
            >
              <div class="create-book-genre-header">
                <span
                  id="create-book-tropes-heading"
                  class="create-book-genre-legend"
                >
                  {{ t("webNovelTropes") }}
                </span>
                <span class="create-book-tropes-count">
                  {{
                    t("tropesSelectedCount", {
                      count: selectedTropes.length
                    })
                  }}
                </span>
              </div>
              <div class="create-book-trope-chips">
                <button
                  v-for="item in tropeOptions"
                  :key="item.tag"
                  type="button"
                  class="create-book-trope-chip"
                  :class="{
                    'is-selected': selectedTropeSet.has(item.tag)
                  }"
                  :title="locale === 'zh-CN' ? item.craftRule : undefined"
                  :aria-pressed="selectedTropeSet.has(item.tag)"
                  :disabled="submitting"
                  @click="toggleTrope(item.tag)"
                >
                  {{ item.tag }}
                </button>
              </div>
            </fieldset>

            <section
              v-if="workspaceType === 'long'"
              class="create-long-blueprint"
              aria-live="polite"
            >
              <strong class="create-long-blueprint-title">
                {{ longCraftT("blueprintTitle") }} · {{ genreLabel(genre) }}
              </strong>
              <dl class="create-long-blueprint-list">
                <div>
                  <dt>{{ t("selectedPositioningLabel") }}</dt>
                  <dd>{{ positioningSummary }}</dd>
                </div>
                <div>
                  <dt>{{ longCraftT("blueprintHookLabel") }}</dt>
                  <dd>{{ longGenreBlueprint.hookFocus }}</dd>
                </div>
                <div>
                  <dt>{{ longCraftT("blueprintSettingLabel") }}</dt>
                  <dd>{{ longGenreBlueprint.settingPillars }}</dd>
                </div>
                <div>
                  <dt>{{ longCraftT("blueprintOpeningLabel") }}</dt>
                  <dd>{{ longGenreBlueprint.openingRhythm }}</dd>
                </div>
                <div>
                  <dt>{{ longCraftT("blueprintFrameworkLabel") }}</dt>
                  <dd>{{ longGenreFrameworkSummary }}</dd>
                </div>
              </dl>
            </section>

            <section
              v-else-if="workspaceType === 'short'"
              class="create-long-blueprint"
              aria-live="polite"
            >
              <strong class="create-long-blueprint-title">
                {{ t("shortBlueprintTitle") }} · {{ genreLabel(genre) }}
              </strong>
              <dl class="create-long-blueprint-list">
                <div>
                  <dt>{{ t("selectedPositioningLabel") }}</dt>
                  <dd>{{ positioningSummary }}</dd>
                </div>
                <div>
                  <dt>{{ t("shortHookLabel") }}</dt>
                  <dd>{{ shortGenreBlueprint.leadInHook }}</dd>
                </div>
                <div>
                  <dt>{{ t("shortConflictLabel") }}</dt>
                  <dd>{{ shortGenreBlueprint.conflictAndAce }}</dd>
                </div>
                <div>
                  <dt>{{ t("shortTwistLabel") }}</dt>
                  <dd>{{ shortGenreBlueprint.coreTwist }}</dd>
                </div>
              </dl>
            </section>

            <div
              v-if="workspaceType === 'mystery'"
              class="create-mystery-board-spec"
            >
              <label class="create-short-book-field">
                <span>{{ mysteryLabels("playerCount") }}</span>
                <input
                  v-model.number="mysteryPlayerCount"
                  type="number"
                  min="2"
                  max="16"
                  :disabled="submitting"
                />
              </label>
              <label class="create-short-book-field">
                <span>{{ mysteryLabels("actCountTarget") }}</span>
                <input
                  v-model.number="mysteryActCountTarget"
                  type="number"
                  min="1"
                  max="12"
                  :disabled="submitting"
                />
              </label>
              <label class="create-short-book-field">
                <span>{{ mysteryLabels("narrativePerson") }}</span>
                <PopupSelect
                  :model-value="mysteryNarrativePerson"
                  :options="mysteryNarrativeOptions"
                  :accessible-label="mysteryLabels('narrativePerson')"
                  :disabled="submitting"
                  align="end"
                  :menu-min-width="300"
                  :menu-z-index="2300"
                  @update:model-value="selectMysteryNarrativePerson"
                />
              </label>
            </div>
          </section>

          <BookLibraryBindings
            :key="`${open}-${workspaceType}`"
            :materials="materials"
            :skills="skills"
            :material-groups="materialGroups"
            :skill-groups="skillGroups"
            :workspace-type="workspaceType"
            :loading="loading"
            :submitting="submitting"
            @change="bindings = $event"
          />
          <BookAgentTeamBindings
            v-model="agentTeamIds"
            :workspace-type="workspaceType"
            :disabled="submitting"
          />

          <div class="dialog-actions create-short-book-actions">
            <span
              v-if="loading"
              class="dialog-action-status"
              aria-live="polite"
            >
              {{ t("loadingMaterialAndSkillLibraries") }}
            </span>
            <button
              class="dialog-secondary-button"
              type="button"
              :disabled="submitting"
              @click="requestClose"
            >
              {{ t("cancel") }}
            </button>
            <button
              class="dialog-primary-button"
              type="submit"
              :disabled="loading || submitting"
            >
              {{
                submitting
                  ? t("creating")
                  : workspaceType === "academic"
                    ? academicT("createAcademicBook")
                    : workspaceType === "long"
                      ? t("createNovel")
                      : workspaceType === "mystery"
                        ? mysteryLabels("createMystery")
                        : workspaceType === "script"
                          ? t("createScreenplay")
                          : t("createBook")
              }}
            </button>
          </div>
        </form>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.dialog-backdrop {
  padding: 16px 24px;
}

.workspace-dialog.create-short-book-dialog {
  display: flex;
  flex-direction: column;
  max-height: min(760px, calc(100vh - 32px));
  overflow: hidden;
}

.dialog-content.create-short-book-form {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding-bottom: 0;
}

.dialog-actions.create-short-book-actions {
  position: sticky;
  bottom: 0;
  z-index: 2;
  margin: 0 -22px;
  padding: 10px 22px 12px;
  border-top: 1px solid var(--theme-line-soft);
  background: var(--surface-main);
}

.create-section-head-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.create-short-binding-modes.create-workspace-type-options {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 4px;
}

.create-short-binding-modes.create-workspace-type-options.is-four-col {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.create-short-book-field input.is-invalid {
  border-color: var(--danger);
  box-shadow: 0 0 0 2px var(--danger-soft);
}

.create-book-field-error {
  color: var(--danger-text);
  font-size: 0.785714rem;
  line-height: 1.4;
}

.create-workspace-type-options .create-workspace-type-tab {
  align-items: flex-start;
  min-width: 0;
  padding: 7px 8px;
}

.create-workspace-type-options .create-workspace-type-tab > span {
  min-width: 0;
}

.create-workspace-type-options .create-workspace-type-tab strong,
.create-workspace-type-options .create-workspace-type-tab small {
  min-width: 0;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.academic-subtype-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 8px;
}

.academic-subtype-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  padding: 10px 12px;
  border-radius: 9px;
  border: 1px solid var(--theme-line-soft);
  background: var(--surface-raised);
  text-align: left;
  cursor: pointer;
}

.academic-subtype-card.is-selected {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.academic-subtype-card strong {
  font-size: 0.8125rem;
  color: var(--text-primary);
}

.academic-subtype-card small,
.academic-create-hint {
  font-size: 0.75rem;
  line-height: 1.4;
  color: var(--text-secondary);
}

.academic-stage-checks {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 8px;
}

.academic-stage-check {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 8px;
  border: 1px solid var(--theme-line-soft);
  background: var(--surface-raised);
  font-size: 0.8125rem;
  color: var(--text-primary);
  cursor: pointer;
}

.create-long-blueprint {
  display: grid;
  gap: 8px;
  padding: 12px 14px;
  border: 1px solid var(--theme-line-soft);
  border-radius: 10px;
  background: var(--surface-muted);
}

.create-long-blueprint-title {
  color: var(--text-primary);
  font-size: 0.821429rem;
  font-weight: 600;
}

.create-long-blueprint-list {
  display: grid;
  gap: 6px;
  margin: 0;
}

.create-long-blueprint-list > div {
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr);
  gap: 8px;
  align-items: baseline;
}

.create-long-blueprint-list dt {
  color: var(--text-tertiary);
  font-size: 0.75rem;
  font-weight: 560;
}

.create-long-blueprint-list dd {
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.785714rem;
  line-height: 1.5;
}

.create-book-genre-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;
}

.create-book-genre-legend {
  color: var(--text-secondary, #55595e);
  font-size: 0.785714rem;
  font-weight: 570;
}

.create-book-channel-switch {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border: 1px solid var(--theme-line);
  border-radius: 10px;
  background: var(--surface-muted);
}

.create-book-channel-option {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 26px;
  padding: 0 12px;
  border-radius: 7px;
  color: var(--text-secondary);
  font-size: 0.785714rem;
  line-height: 1;
  cursor: pointer;
  user-select: none;
}

.create-book-channel-option:hover {
  color: var(--text-primary);
}

.create-book-channel-option.is-selected {
  background: var(--accent-soft);
  color: var(--text-primary);
  font-weight: 600;
}

.create-book-channel-option:has(input:focus-visible) {
  outline: 2px solid color-mix(in srgb, var(--accent) 55%, transparent);
  outline-offset: 1px;
}

.create-book-channel-option:has(input:disabled) {
  opacity: 0.55;
  cursor: not-allowed;
}

.create-book-channel-option input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}

.create-short-genre-option {
  padding: 0 4px;
  white-space: nowrap;
}

.create-book-pacing-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin-top: 7px;
}

.create-book-pacing-grid.is-two-col {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.create-book-pacing-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  padding: 9px 11px;
  border: 1px solid var(--theme-line);
  border-radius: 9px;
  background: var(--surface-raised);
  text-align: left;
  cursor: pointer;
}

.create-book-pacing-card:hover:not(:disabled) {
  background: var(--surface-muted);
}

.create-book-pacing-card.is-selected {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.create-book-pacing-card strong {
  color: var(--text-primary);
  font-size: 0.8125rem;
  font-weight: 600;
}

.create-book-pacing-card small {
  color: var(--text-secondary);
  font-size: 0.714286rem;
  line-height: 1.4;
}

.create-book-tropes-count {
  color: var(--text-tertiary);
  font-size: 0.714286rem;
}

.create-book-trope-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.create-book-trope-chip {
  min-height: 28px;
  padding: 0 10px;
  border: 1px solid var(--theme-line);
  border-radius: 999px;
  background: var(--surface-main);
  color: var(--text-secondary);
  font-size: 0.785714rem;
  cursor: pointer;
}

.create-book-trope-chip:hover:not(:disabled) {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.create-book-trope-chip.is-selected {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--text-primary);
  font-weight: 600;
}

.create-book-pacing-card:disabled,
.create-book-trope-chip:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

@media (max-width: 760px) {
  .create-book-pacing-grid,
  .create-book-pacing-grid.is-two-col {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 719px) {
  .create-short-binding-modes.create-workspace-type-options {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .create-short-binding-modes.create-workspace-type-options.is-four-col {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.create-imitation-shortcut {
  min-height: 27px;
  padding: 0 10px;
  border-radius: 999px;
  color: var(--accent);
  font-size: 0.75rem;
  font-weight: 560;
}

.dialog-close {
  color: color-mix(in srgb, var(--text-secondary) 80%, var(--text-primary));
}

input::placeholder,
:deep(.lib-picker-search-input::placeholder) {
  color: color-mix(in srgb, var(--text-secondary) 80%, var(--text-primary));
  opacity: 1;
}
</style>
