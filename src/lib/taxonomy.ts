import { slugify } from "@/lib/utils";

/**
 * Cross-cutting research topics used as secondary filters *within* a bioRxiv
 * / medRxiv subject. Kept small and method/approach oriented so the list stays
 * useful as the corpus grows — not a parallel subject taxonomy.
 */
export const CONTROLLED_TOPICS = [
  {
    name: "CRISPR & gene editing",
    slug: "crispr-gene-editing",
    aliases: ["crispr", "gene editing", "cas9", "genome editing", "gene therapy"],
  },
  {
    name: "Single-cell",
    slug: "single-cell",
    aliases: ["single cell", "scrnaseq", "sc-rna-seq", "single-cell rna-seq"],
  },
  {
    name: "Genomics",
    slug: "genomics",
    aliases: ["genome sequencing", "wgs", "exome", "genetic screening"],
  },
  {
    name: "Transcriptomics",
    slug: "transcriptomics",
    aliases: ["rna-seq", "rnaseq", "gene expression"],
  },
  {
    name: "Proteomics",
    slug: "proteomics",
    aliases: ["mass spectrometry", "protein profiling"],
  },
  {
    name: "Multi-omics",
    slug: "multi-omics",
    aliases: ["multiomics", "multi omics", "integrative omics"],
  },
  {
    name: "Structural biology",
    slug: "structural-biology",
    aliases: ["cryo-em", "crystallography", "protein structure"],
  },
  {
    name: "Machine learning",
    slug: "machine-learning",
    aliases: ["deep learning", "ai", "artificial intelligence", "neural network"],
  },
  {
    name: "Computational modeling",
    slug: "computational-modeling",
    aliases: [
      "bayesian modeling",
      "simulation",
      "systems modeling",
      "mathematical model",
    ],
  },
  {
    name: "Imaging",
    slug: "imaging",
    aliases: [
      "brain imaging",
      "microscopy",
      "mri",
      "fMRI",
      "radiology",
      "eye-tracking",
    ],
  },
  {
    name: "Biomarkers",
    slug: "biomarkers",
    aliases: ["biomarker", "diagnostic marker", "prognostic marker"],
  },
  {
    name: "Drug discovery",
    slug: "drug-discovery",
    aliases: [
      "therapeutics",
      "chemotherapy",
      "chemotherapy response",
      "pharmacology",
      "drug development",
      "broad-spectrum therapy",
    ],
  },
  {
    name: "Clinical trials",
    slug: "clinical-trials",
    aliases: ["clinical trial", "phase 1", "phase 2", "randomized trial"],
  },
  {
    name: "Immunology & vaccines",
    slug: "immunology-vaccines",
    aliases: ["vaccine", "vaccines", "immune response", "immunotherapy", "antibody"],
  },
  {
    name: "Microbiome",
    slug: "microbiome",
    aliases: ["gut microbiome", "microbiota", "metagenomics"],
  },
  {
    name: "Infectious disease",
    slug: "infectious-disease",
    aliases: [
      "virus",
      "bacterial infection",
      "pathogen",
      "hepatitis",
      "hiv",
      "prophage",
      "prophage analysis",
    ],
  },
  {
    name: "Cancer",
    slug: "cancer",
    aliases: ["oncology", "tumor", "tumour", "metastasis", "carcinoma"],
  },
  {
    name: "Neuroscience methods",
    slug: "neuroscience-methods",
    aliases: ["electrophysiology", "optogenetics", "neural circuits"],
  },
  {
    name: "Stem cells & organoids",
    slug: "stem-cells-organoids",
    aliases: ["stem cells", "ips cells", "ipsc", "organoid", "organoids"],
  },
  {
    name: "Synthetic biology",
    slug: "synthetic-biology",
    aliases: ["genetic circuit", "engineered biology"],
  },
  {
    name: "Phase separation",
    slug: "phase-separation",
    aliases: ["biomolecular condensate", "liquid-liquid phase separation", "llps"],
  },
  {
    name: "Aging",
    slug: "aging",
    aliases: ["senescence", "longevity", "ageing"],
  },
  {
    name: "Development",
    slug: "development",
    aliases: ["embryogenesis", "morphogenesis", "developmental"],
  },
  {
    name: "Epidemiology",
    slug: "epidemiology",
    aliases: ["outbreak", "incidence", "prevalence"],
  },
  {
    name: "Public & global health",
    slug: "public-global-health",
    aliases: [
      "global health",
      "public health",
      "sdg",
      "sdg progress",
      "health policy",
    ],
  },
  {
    name: "Women's health",
    slug: "womens-health",
    aliases: ["endometriosis", "reproductive health", "maternal health"],
  },
  {
    name: "Mental health",
    slug: "mental-health",
    aliases: [
      "psychiatry",
      "schizophrenia",
      "depression",
      "anxiety",
      "risk-taking",
    ],
  },
  {
    name: "Diagnostics & testing",
    slug: "diagnostics-testing",
    aliases: [
      "rapid testing",
      "diagnostic",
      "point-of-care",
      "assay",
      "screening",
    ],
  },
  {
    name: "Bioengineering",
    slug: "bioengineering",
    aliases: ["biomaterials", "tissue engineering", "sonophoresis", "device"],
  },
  {
    name: "Plant & agriculture",
    slug: "plant-agriculture",
    aliases: ["crop", "fusarium", "plant pathogen", "agriculture"],
  },
  {
    name: "Ecology & evolution",
    slug: "ecology-evolution",
    aliases: ["phylogenetics", "population genetics", "biodiversity"],
  },
  {
    name: "Research methods",
    slug: "research-methods",
    aliases: [
      "synthetic data",
      "research integrity",
      "reproducibility",
      "open science",
      "statistics",
    ],
  },
] as const;

export type ControlledTopic = (typeof CONTROLLED_TOPICS)[number];

const BY_SLUG = new Map<string, ControlledTopic>(
  CONTROLLED_TOPICS.map((t) => [t.slug, t])
);

/** Alias slug → canonical topic. Built once from names + aliases. */
const ALIAS_TO_TOPIC = (() => {
  const map = new Map<string, ControlledTopic>();
  for (const topic of CONTROLLED_TOPICS) {
    map.set(topic.slug, topic);
    map.set(slugify(topic.name), topic);
    for (const alias of topic.aliases) {
      map.set(slugify(alias), topic);
    }
  }
  return map;
})();

export const CONTROLLED_TOPIC_NAMES = CONTROLLED_TOPICS.map((t) => t.name);
export const CONTROLLED_TOPIC_SLUGS = new Set(CONTROLLED_TOPICS.map((t) => t.slug));

/**
 * Map a free-form or model-emitted tag onto a controlled topic.
 * Returns null when nothing in the vocabulary matches.
 */
export function normalizeTopic(
  raw: string
): { name: string; slug: string } | null {
  const slug = slugify(raw);
  if (!slug) return null;

  const direct = ALIAS_TO_TOPIC.get(slug) ?? BY_SLUG.get(slug);
  if (direct) return { name: direct.name, slug: direct.slug };

  // Soft match: alias contained in input or vice versa (handles "CRISPR screens").
  for (const [alias, topic] of ALIAS_TO_TOPIC) {
    if (alias.length < 4) continue;
    if (slug.includes(alias) || alias.includes(slug)) {
      return { name: topic.name, slug: topic.slug };
    }
  }
  return null;
}

/** Dedupe and map a list of raw tags onto the controlled vocabulary. */
export function normalizeTopics(
  rawTags: string[],
  max = 4
): { name: string; slug: string }[] {
  const seen = new Map<string, string>();
  for (const raw of rawTags) {
    const hit = normalizeTopic(raw);
    if (hit && !seen.has(hit.slug)) seen.set(hit.slug, hit.name);
    if (seen.size >= max) break;
  }
  return Array.from(seen.entries()).map(([slug, name]) => ({ name, slug }));
}
