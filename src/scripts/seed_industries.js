/* global process */
// Seed portal industries into Spoke saas.entities (entity_type = 'industry', slug = 'ind-<slug>').
// Additive upsert on (app_slug, entity_type, slug) + append-only saas.events row per write.
// Usage: node src/scripts/seed_industries.js --dev|--prod [--dry]
import { industries } from '../workspace/data/industries.js';
import { loadRootEnv } from './loadRootEnv.js';
import { requireSpokeConfig, upsertSpokeEntity, toSlug } from './spokeEntitiesRest.js';

loadRootEnv();

const args = process.argv.slice(2);
const isDev = args.includes('--dev') || args.includes('dev');
const isProd = args.includes('--prod') || args.includes('prod');
const isDry = args.includes('--dry');

if (!isDev && !isProd) {
  console.error('SAFETY ERROR: No target environment specified. Pass --dev OR --prod explicitly.');
  console.error('  Example: node src/scripts/seed_industries.js --dev --dry');
  process.exit(1);
}

console.log(`Target environment: ${isDev ? 'DEVELOPMENT (TEST)' : 'PRODUCTION'}${isDry ? ' (dry run)' : ''}`);
const cfg = requireSpokeConfig();

async function seed() {
  console.log(`Seeding ${industries.length.toLocaleString()} industry entities into saas.entities...`);
  let ok = 0;
  for (const industry of industries) {
    const baseSlug = toSlug(industry.slug || industry.name, 'industry');
    const slug = `ind-${baseSlug}`;
    const data = {
      slug: baseSlug,
      name: industry.name,
      icon: industry.icon,
      description: industry.description,
      content: {
        challenges: industry.challenges,
        solutions: industry.solutions,
        technologies: industry.technologies,
        caseStudy: industry.caseStudy,
      },
      is_active: true,
    };
    if (isDry) {
      console.log(`[dry] would upsert industry/${slug}`);
      continue;
    }
    try {
      await upsertSpokeEntity(cfg, 'industry', { slug, name: industry.name, data, actor: 'script:seed_industries' });
      ok += 1;
      console.log(`Upserted industry/${slug}`);
    } catch (err) {
      console.error(String(err?.message || err));
    }
  }
  if (!isDry) console.log(`Done: ${ok.toLocaleString()} / ${industries.length.toLocaleString()} upserted.`);
}

seed();
