/* global process */
// Seed assessment templates into Spoke saas.entities (entity_type = 'assessment_template', slug = legacy slug).
// One row per template (upsert on app_slug, entity_type, slug); data.version is bumped on each re-seed and the
// previous content is kept in data.previous_versions. Append-only saas.events row per write. No deletes.
// Usage: node src/scripts/seed_assessment_templates.js --dev|--prod [--dry]
import { assessmentConfigs } from '../components/assessments/definitions.js';
import { loadRootEnv } from './loadRootEnv.js';
import { requireSpokeConfig, listSpokeEntities, upsertSpokeEntity, toSlug } from './spokeEntitiesRest.js';

loadRootEnv();

const args = process.argv.slice(2);
const isDev = args.includes('--dev') || args.includes('dev');
const isProd = args.includes('--prod') || args.includes('prod');
const isDry = args.includes('--dry');

if (!isDev && !isProd) {
  console.error('SAFETY ERROR: No target environment specified. Pass --dev OR --prod explicitly.');
  console.error('  Example: node src/scripts/seed_assessment_templates.js --dev --dry');
  process.exit(1);
}

console.log(`Target environment: ${isDev ? 'DEVELOPMENT (TEST)' : 'PRODUCTION'}${isDry ? ' (dry run)' : ''}`);
const cfg = requireSpokeConfig();

async function seed() {
  console.log('Seeding assessment_template entities into saas.entities...');
  for (const [rawSlug, config] of Object.entries(assessmentConfigs)) {
    const slug = toSlug(rawSlug, 'assessment');
    try {
      const existing = (await listSpokeEntities(cfg, 'assessment_template', { slug, includeArchived: true }))[0] || null;
      const prev = existing?.data || {};
      const currentVersion = Number(prev.version) || 0;
      const newVersion = currentVersion + 1;
      const content = { steps: config.steps };
      const previousVersions = Array.isArray(prev.previous_versions) ? prev.previous_versions.slice(-9) : [];
      if (currentVersion > 0 && prev.content) {
        previousVersions.push({ version: currentVersion, title: prev.title, content: prev.content });
      }
      const data = {
        ...prev,
        slug,
        title: config.title,
        description: config.description,
        content,
        version: newVersion,
        previous_versions: previousVersions,
        is_active: true,
      };
      if (isDry) {
        console.log(`[dry] would upsert assessment_template/${slug} v${newVersion}`);
        continue;
      }
      await upsertSpokeEntity(cfg, 'assessment_template', {
        slug,
        name: config.title,
        data,
        actor: 'script:seed_assessment_templates',
      });
      console.log(`Upserted assessment_template/${slug} v${newVersion}`);
    } catch (err) {
      console.error(`Error seeding ${slug}: ${String(err?.message || err)}`);
    }
  }
}

seed();
