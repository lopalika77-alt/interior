import { STYLES } from "./styles.js";
import { DESIGNERS } from "./designers.js";
import { PROJECTS } from "./projects.js";
import { REVIEWS } from "./reviews.js";
import { ARTICLES } from "./articles.js";
import { FAQ_ITEMS } from "./faq.js";
import { PROCESS_STAGES } from "./process.js";

function pushToMapArray(map, key, item) {
  const list = map.get(key);
  if (list) list.push(item);
  else map.set(key, [item]);
}

export const styleById = new Map();
export const designerById = new Map();
export const projectById = new Map();
export const reviewById = new Map();
export const articleById = new Map();
export const faqById = new Map();
export const stageById = new Map();

export const projectsByStyleId = new Map();
export const projectsByDesignerId = new Map();
export const reviewsByProjectId = new Map();
export const reviewsByStyleId = new Map();
export const citiesList = [];

export const CITY_OPTIONS = [];

export let indexesVersion = 0;

export function rebuildIndexes() {
  styleById.clear();
  designerById.clear();
  projectById.clear();
  reviewById.clear();
  articleById.clear();
  faqById.clear();
  stageById.clear();
  projectsByStyleId.clear();
  projectsByDesignerId.clear();
  reviewsByProjectId.clear();
  reviewsByStyleId.clear();
  citiesList.length = 0;

  for (const s of STYLES) styleById.set(s.id, s);
  for (const d of DESIGNERS) designerById.set(d.id, d);
  for (const p of PROJECTS) projectById.set(p.id, p);
  for (const r of REVIEWS) reviewById.set(r.id, r);
  for (const a of ARTICLES) articleById.set(a.id, a);
  for (const f of FAQ_ITEMS) faqById.set(f.id, f);
  for (const s of PROCESS_STAGES) stageById.set(s.id, s);

  const seenCities = new Set();
  for (const project of PROJECTS) {
    pushToMapArray(projectsByStyleId, project.styleId, project);
    for (const designerId of project.designerIds || []) {
      pushToMapArray(projectsByDesignerId, designerId, project);
    }
    if (project.city && !seenCities.has(project.city)) {
      seenCities.add(project.city);
      citiesList.push(project.city);
    }
  }

  for (const review of REVIEWS) {
    pushToMapArray(reviewsByProjectId, review.projectId, review);
    pushToMapArray(reviewsByStyleId, review.styleId, review);
  }

  CITY_OPTIONS.length = 0;
  CITY_OPTIONS.push("Все города", ...citiesList);
  indexesVersion += 1;
}

rebuildIndexes();
