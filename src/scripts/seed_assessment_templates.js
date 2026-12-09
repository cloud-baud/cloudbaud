import { createClient } from '@supabase/supabase-js';
import { assessmentConfigs } from '../components/assessments/definitions.js';
import { loadRootEnv } from './loadRootEnv.js';

loadRootEnv();

const args = process.argv.slice(2);
const isDev = args.includes('--dev') || args.includes('dev');
const isProd = args.includes('--prod') || args.includes('prod');

if (!isDev && !isProd) {
    console.error('❌ SAFETY ERROR: No target environment specified.');
    console.error('   Please specify --dev OR --prod explicitly.');
    console.error('   Example: node scripts/seed_assessment_templates.js --dev');
    process.exit(1);
}

console.log(`Target Environment: ${isDev ? 'DEVELOPMENT (TEST)' : 'PRODUCTION'}`);

const supabaseUrl =
    process.env.CLOUDBAUD_SUPABASE_SPOKE_URL ||
    process.env.VITE_CLOUDBAUD_SUPABASE_HUB_URL ||
    process.env.SUPABASE_URL ||
    '';

// Select the appropriate server-side Service Role Key (preferred) or Publishable Key
const serviceKey =
    process.env.CLOUDBAUD_SUPABASE_SPOKE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    '';

const publishableKey =
    process.env.CLOUDBAUD_SUPABASE_SPOKE_PUBLISHABLE_KEY ||
    process.env.VITE_CLOUDBAUD_SUPABASE_HUB_PUBLISHABLE_KEY ||
    '';

const supabaseKey = serviceKey || publishableKey;

console.log(`Connecting to: ${supabaseUrl}`);
if (serviceKey) {
    console.log('Using: Service Role Key (Admin Privileges)');
} else {
    console.warn('Using: Anon Key (Warning: RLS might block inserts)');
}

if (!supabaseUrl || !supabaseKey) {
    console.error('Missing Credentials. Please check .env.test (or .env).');
    console.error(`Required for ${isDev ? 'DEV' : 'PROD'}: URL and KEY.`);
    process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function seed() {
    console.log('Seeding assessment templates...');

    for (const [slug, config] of Object.entries(assessmentConfigs)) {
        console.log(`Processing ${slug}...`);

        // Check for existing active version
        const { data: existing, error: fetchError } = await supabase
            .from('assessment_templates')
            .select('id, version')
            .eq('slug', slug)
            .order('version', { ascending: false })
            .limit(1);

        if (fetchError) {
            // If table doesn't exist, this will fail.
            // We can't Create Table from here easily without SQL editor or specific privileges/RPC.
            console.error(`Error fetching existing for ${slug}. Does the table exist?`, fetchError);
            continue;
        }

        const currentVersion = existing && existing.length > 0 ? existing[0].version : 0;
        const newVersion = currentVersion + 1;

        const payload = {
            slug: slug,
            title: config.title,
            description: config.description,
            content: { steps: config.steps },
            version: newVersion,
            is_active: true
        };

        const { error } = await supabase
            .from('assessment_templates')
            .insert(payload);

        if (error) {
            console.error(`Error inserting ${slug}:`, error);
        } else {
            console.log(`Inserted ${slug} v${newVersion}`);

            // Deactivate older versions
            if (currentVersion > 0) {
                const { error: updateError } = await supabase
                    .from('assessment_templates')
                    .update({ is_active: false })
                    .eq('slug', slug)
                    .lt('version', newVersion);

                if (updateError) console.error("Error deactivating old versions", updateError);
            }
        }
    }
}

seed();
