import type {
  LongBookSummary,
  LongWorkspaceIndexSnapshot
} from "@writer/contracts";
import type { ResourceTreeNode } from "../types/workspace";
import { createLongChapterLookup } from "../types/longIndexedChapter";
import {
  reconcileLongWorkspaceSelection,
  type LongWorkspaceSelection
} from "../types/longWorkspace";
import { projectLongWorkspaceNavigation } from "./longWorkspaceResourceTree";

/** File revisions and prose/plot summaries do not change the visible directory. */
const navigationKeys = new WeakMap<
  LongBookSummary,
  WeakMap<LongWorkspaceIndexSnapshot, string>
>();
const emptyIndexKeys = new WeakMap<LongBookSummary, string>();

function buildSummaryStamp(book: LongBookSummary): string {
  const nav = book.navigation;
  const volStamp = nav.volumes
    .map((v) => `${v.id}:${v.order}:${v.title}`)
    .join("|");
  const arcStamp = nav.arcs
    .map((a) => `${a.id}:${a.volumeId}:${a.order}:${a.title}`)
    .join("|");
  const cardStamp = nav.chapterCards
    .map(
      (c) =>
        `${c.id}:${c.volumeId}:${c.primaryArcId ?? ""}:${c.narrativeOrder}:${c.bodyStatus}:${c.title}`
    )
    .join("|");
  const charTypeStamp = nav.characterTypes
    .map((t) => `${t.id}:${t.order}:${t.title}`)
    .join("|");
  const charStamp = (nav.characters ?? [])
    .map((c) => `${c.id}:${c.group}:${c.order}:${c.name}`)
    .join("|");
  const worldStamp = nav.worldbuilding
    .map((w) => `${w.id}:${w.format}:${w.order}:${w.title}`)
    .join("|");
  const c = nav.counts;
  return `${book.title}\u0001${volStamp}\u0001${arcStamp}\u0001${cardStamp}\u0001${charTypeStamp}\u0001${charStamp}\u0001${worldStamp}\u0001${c.worldbuildingCategories}:${c.characters}:${c.volumes}:${c.arcs}:${c.chapterCards}:${c.foreshadowingThreads}:${c.committedChapters}`;
}

function navigationKey(
  book: LongBookSummary,
  index?: LongWorkspaceIndexSnapshot | null
) {
  if (!index) {
    const cached = emptyIndexKeys.get(book);
    if (cached) return cached;
    const key = `${buildSummaryStamp(book)}\u0002null`;
    emptyIndexKeys.set(book, key);
    return key;
  }
  let keysForBook = navigationKeys.get(book);
  if (!keysForBook) {
    keysForBook = new WeakMap<LongWorkspaceIndexSnapshot, string>();
    navigationKeys.set(book, keysForBook);
  }
  const cached = keysForBook.get(index);
  if (cached) return cached;
  const fs = index.featureSettings;
  const settingsStamp = `${fs.worldbuildingItemLayout ?? ""}:${fs.characterAndContinuityItemLayout ?? ""}:${fs.plotItemLayout ?? ""}`;
  const worldStamp = index.worldbuilding
    .map((cat) =>
      cat.format === "list"
        ? `${cat.id}:list:${cat.overview?.id ?? ""}:${cat.items.map((i) => `${i.id}:${i.order}:${i.title}`).join(",")}`
        : `${cat.id}:text:${cat.file.id}`
    )
    .join("|");
  const charFilesStamp = index.characterFiles
    .map((cf) => cf.characterId)
    .join(",");
  const chaptersStamp = index.chapters
    .map(
      (ch) =>
        `${ch.chapterCardId}:${ch.bodyStatus}:${ch.commitId ?? ""}:${ch.body.id}:${ch.characterContinuity.length}`
    )
    .join("|");
  const commitsStamp = index.ledger.commits
    .map(
      (cm) =>
        `${cm.id}:${cm.sequence}:${cm.mode}:${cm.chapterCardId}:${(cm.chapterCardIds ?? []).join(",")}`
    )
    .join("|");
  const key = `${buildSummaryStamp(book)}\u0002${settingsStamp}\u0002${worldStamp}\u0002${charFilesStamp}\u0002${chaptersStamp}\u0002${commitsStamp}`;
  keysForBook.set(index, key);
  return key;
}

/** Owned by one workspace tree; deleted books release their nodes and snapshots. */
export function createLongWorkspaceNavigationCache() {
  const entries = new Map<
    string,
    {
      key: string;
      language: string;
      catalog: unknown;
      nodes: ResourceTreeNode[];
      book: LongBookSummary;
      index: LongWorkspaceIndexSnapshot | null;
      lookup: ReturnType<typeof createLongChapterLookup> | undefined;
      resolved: Map<string, LongWorkspaceSelection>;
    }
  >();

  return {
    retain(ids: ReadonlySet<string>) {
      for (const id of entries.keys()) if (!ids.has(id)) entries.delete(id);
    },
    project(
      book: LongBookSummary,
      index: LongWorkspaceIndexSnapshot | null,
      language: string,
      catalog?: unknown
    ) {
      const previous = entries.get(book.id);
      if (
        previous?.book === book &&
        previous?.index === index &&
        previous.language === language &&
        previous.catalog === catalog
      ) {
        return previous.nodes;
      }
      const key = navigationKey(book, index);
      if (
        previous?.key === key &&
        previous.language === language &&
        previous.catalog === catalog
      ) {
        previous.book = book;
        previous.index = index;
        previous.lookup = undefined;
        previous.resolved.clear();
        return previous.nodes;
      }
      const entry = {
        key,
        language,
        catalog,
        nodes: projectLongWorkspaceNavigation(book, index),
        book,
        index,
        lookup: undefined as
          ReturnType<typeof createLongChapterLookup> | undefined,
        resolved: new Map<string, LongWorkspaceSelection>()
      };
      function bind(nodes: ResourceTreeNode[]) {
        for (const node of nodes) {
          const requested = node.longWorkspaceSelection;
          if (requested) {
            // Navigation keeps its identity; opening it resolves current files,
            // permissions and tabs against the most recent authoritative index.
            entry.resolved.set(node.id, requested);
            Object.defineProperty(node, "longWorkspaceSelection", {
              enumerable: true,
              get() {
                let resolved = entry.resolved.get(node.id);
                if (!resolved) {
                  resolved = requested;
                  if (entry.index) {
                    entry.lookup ??= createLongChapterLookup(
                      entry.book,
                      entry.index
                    );
                    resolved = requested.key.startsWith("root:")
                      ? {
                          ...requested,
                          breadcrumbs: [
                            entry.book.title,
                            ...requested.breadcrumbs.slice(1)
                          ],
                          files: []
                        }
                      : (reconcileLongWorkspaceSelection(
                          entry.book,
                          entry.index,
                          requested,
                          entry.lookup
                        ) ?? requested);
                  }
                  entry.resolved.set(node.id, resolved);
                }
                return resolved;
              }
            });
          }
          if (node.children) bind(node.children);
        }
      }
      bind(entry.nodes);
      entries.set(book.id, entry);
      return entry.nodes;
    }
  };
}
