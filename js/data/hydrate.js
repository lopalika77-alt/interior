import { PROJECTS } from "./projects.js";
import { STYLES } from "./styles.js";
import { DESIGNERS } from "./designers.js";
import { ARTICLES } from "./articles.js";
import { REVIEWS } from "./reviews.js";
import { FAQ_ITEMS } from "./faq.js";
import { PROCESS_STAGES } from "./process.js";
import { QUICK_PROMPTS, ASSISTANT_KB } from "./assistant-kb.js";
import { rebuildIndexes } from "./indexes.js";

function replaceArray(target, next) {
  if (!Array.isArray(next)) return false;
  target.length = 0;
  for (const item of next) target.push(item);
  return true;
}

/**
 * Applies server-provided content over the static JS module data.
 * Returns true if any section changed.
 */
export function applyServerContent(bootstrap) {
  if (!bootstrap || typeof bootstrap !== "object") return false;
  let changed = false;

  if (replaceArray(PROJECTS, bootstrap.projects)) changed = true;
  if (replaceArray(STYLES, bootstrap.styles)) changed = true;
  if (replaceArray(DESIGNERS, bootstrap.designers)) changed = true;
  if (replaceArray(ARTICLES, bootstrap.articles)) changed = true;
  if (replaceArray(FAQ_ITEMS, bootstrap.faq)) changed = true;
  if (replaceArray(PROCESS_STAGES, bootstrap.process)) changed = true;

  // Only replace "seed" reviews; user-submitted reviews come from /api/reviews.
  if (replaceArray(REVIEWS, bootstrap.reviews)) changed = true;

  if (bootstrap.assistant) {
    if (replaceArray(QUICK_PROMPTS, bootstrap.assistant.quickPrompts)) changed = true;
    if (replaceArray(ASSISTANT_KB, bootstrap.assistant.kb)) changed = true;
  }

  if (changed) rebuildIndexes();
  return changed;
}

export function contentSections() {
  return { PROJECTS, STYLES, DESIGNERS, ARTICLES, REVIEWS, FAQ_ITEMS, PROCESS_STAGES, QUICK_PROMPTS, ASSISTANT_KB };
}
