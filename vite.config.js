import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { handleNavRequest } from './netlify/functions/nav.js';
import { handleSettingsRequest } from './netlify/functions/settings.js';
import { handleThemeRequest } from './netlify/functions/theme.js';
import { handleTaxYearsRequest } from './netlify/functions/tax-years.js';
import { handleEntitiesRequest } from './netlify/functions/entities.js';
import { handleBacklogFederationRequest } from './netlify/functions/backlog-federation.js';
import { handleEmailsRequest } from './netlify/functions/emails.js';
import { handleHostingerMailRequest } from './netlify/functions/hostinger-mail.js';
import { handleEmailAccountsRequest } from './netlify/functions/email-accounts.js';
import { handleChannelsRequest } from './netlify/functions/channels.js';
import { handleFinanceRequest } from './netlify/functions/finance.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function cloudbaudNavApiPlugin(env) {
  return {
    name: 'cloudbaud-nav-api',
    configureServer(server) {
      server.middlewares.use('/api/theme', async (req, res, next) => {
        if (!req.url) return next();
        try {
          let body = null;
          if (req.method !== 'GET' && req.method !== 'HEAD') {
            const chunks = [];
            for await (const chunk of req) chunks.push(chunk);
            const raw = Buffer.concat(chunks).toString('utf8');
            if (raw.trim()) body = JSON.parse(raw);
          }
          const result = await handleThemeRequest({
            method: req.method,
            headers: req.headers,
            body,
            env,
          });
          res.statusCode = result.status;
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify(result.body));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err?.message || 'Theme API middleware error' }));
        }
      });

      server.middlewares.use('/api/settings', async (req, res, next) => {
        if (!req.url) return next();
        try {
          const result = await handleSettingsRequest({
            method: req.method,
            headers: req.headers,
            env,
          });
          res.statusCode = result.status;
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify(result.body));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err?.message || 'Settings API middleware error' }));
        }
      });

      server.middlewares.use('/api/channels', async (req, res, next) => {
        if (!req.url) return next();
        try {
          let body = null;
          if (req.method !== 'GET' && req.method !== 'HEAD') {
            const chunks = [];
            for await (const chunk of req) chunks.push(chunk);
            const raw = Buffer.concat(chunks).toString('utf8');
            if (raw.trim()) body = JSON.parse(raw);
          }
          const result = await handleChannelsRequest({
            method: req.method,
            headers: req.headers,
            body,
            env,
          });
          res.statusCode = result.status;
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify(result.body));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err?.message || 'Channels API middleware error' }));
        }
      });

      server.middlewares.use('/api/nav', async (req, res, next) => {
        if (!req.url) return next();
        try {
          let body = null;
          if (req.method !== 'GET' && req.method !== 'HEAD') {
            const chunks = [];
            for await (const chunk of req) chunks.push(chunk);
            const raw = Buffer.concat(chunks).toString('utf8');
            if (raw.trim()) body = JSON.parse(raw);
          }
          const result = await handleNavRequest({
            method: req.method,
            url: `/api/nav${req.url === '/' ? '' : req.url}`,
            headers: req.headers,
            body,
            env,
          });
          res.statusCode = result.status;
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify(result.body));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err?.message || 'Nav API middleware error' }));
        }
      });

      server.middlewares.use('/api/entities', async (req, res, next) => {
        if (!req.url) return next();
        try {
          let body = null;
          if (req.method !== 'GET' && req.method !== 'HEAD') {
            const chunks = [];
            for await (const chunk of req) chunks.push(chunk);
            const raw = Buffer.concat(chunks).toString('utf8');
            if (raw.trim()) {
              try {
                body = JSON.parse(raw);
              } catch {
                res.statusCode = 400;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ ok: false, error: 'Invalid JSON request body.' }));
                return;
              }
            }
          }
          const result = await handleEntitiesRequest({
            method: req.method,
            url: `/api/entities${req.url === '/' ? '' : req.url}`,
            headers: req.headers,
            body,
            env,
          });
          res.statusCode = result.status;
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify(result.body));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err?.message || 'Entities API middleware error' }));
        }
      });

      server.middlewares.use('/api/backlog-federation', async (req, res, next) => {
        if (!req.url) return next();
        try {
          let body = null;
          if (req.method !== 'GET' && req.method !== 'HEAD') {
            const chunks = [];
            for await (const chunk of req) chunks.push(chunk);
            const raw = Buffer.concat(chunks).toString('utf8');
            if (raw.trim()) {
              try {
                body = JSON.parse(raw);
              } catch {
                res.statusCode = 400;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ ok: false, error: 'Invalid JSON request body.' }));
                return;
              }
            }
          }
          const result = await handleBacklogFederationRequest({
            method: req.method,
            headers: req.headers,
            body,
            env,
          });
          res.statusCode = result.status;
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify(result.body));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err?.message || 'Backlog Federation API middleware error' }));
        }
      });

      server.middlewares.use('/api/emails', async (req, res, next) => {
        if (!req.url) return next();
        try {
          let body = null;
          if (req.method !== 'GET' && req.method !== 'HEAD') {
            const chunks = [];
            for await (const chunk of req) chunks.push(chunk);
            const raw = Buffer.concat(chunks).toString('utf8');
            if (raw.trim()) body = JSON.parse(raw);
          }
          const result = await handleEmailsRequest({
            method: req.method,
            url: `/api/emails${req.url === '/' ? '' : req.url}`,
            headers: req.headers,
            body,
            env,
          });
          res.statusCode = result.status;
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify(result.body));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err?.message || 'Emails API middleware error' }));
        }
      });

      server.middlewares.use('/api/hostinger-mail', async (req, res, next) => {
        if (!req.url) return next();
        try {
          let body = null;
          if (req.method !== 'GET' && req.method !== 'HEAD') {
            const chunks = [];
            for await (const chunk of req) chunks.push(chunk);
            const raw = Buffer.concat(chunks).toString('utf8');
            if (raw.trim()) body = JSON.parse(raw);
          }
          const result = await handleHostingerMailRequest({
            method: req.method,
            url: `/api/hostinger-mail${req.url === '/' ? '' : req.url}`,
            headers: req.headers,
            body,
            env,
          });
          res.statusCode = result.status;
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify(result.body));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err?.message || 'Hostinger Mail API middleware error' }));
        }
      });

      server.middlewares.use('/api/email-accounts', async (req, res, next) => {
        if (!req.url) return next();
        try {
          let body = null;
          if (req.method !== 'GET' && req.method !== 'HEAD') {
            const chunks = [];
            for await (const chunk of req) chunks.push(chunk);
            const raw = Buffer.concat(chunks).toString('utf8');
            if (raw.trim()) body = JSON.parse(raw);
          }
          const result = await handleEmailAccountsRequest({
            method: req.method,
            url: `/api/email-accounts${req.url === '/' ? '' : req.url}`,
            headers: req.headers,
            body,
            env,
          });
          res.statusCode = result.status;
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify(result.body));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err?.message || 'Email Accounts API middleware error' }));
        }
      });

      server.middlewares.use('/api/tax-years', async (req, res, next) => {
        if (!req.url) return next();
        try {
          let body = null;
          if (req.method !== 'GET' && req.method !== 'HEAD') {
            const chunks = [];
            for await (const chunk of req) chunks.push(chunk);
            const raw = Buffer.concat(chunks).toString('utf8');
            if (raw.trim()) body = JSON.parse(raw);
          }
          const result = await handleTaxYearsRequest({
            method: req.method,
            url: `/api/tax-years${req.url === '/' ? '' : req.url}`,
            headers: req.headers,
            body,
            env,
          });
          res.statusCode = result.status;
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify(result.body));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err?.message || 'Tax Years API middleware error' }));
        }
      });

      server.middlewares.use('/api/finance/bank-feeds/webhook', async (req, res, next) => {
        if (!req.url) return next();
        try {
          let rawBody = '';
          if (req.method !== 'GET' && req.method !== 'HEAD') {
            const chunks = [];
            for await (const chunk of req) chunks.push(chunk);
            rawBody = Buffer.concat(chunks).toString('utf8');
          }
          const mod = await server.ssrLoadModule('/netlify/functions/bank-feeds-webhook.js');
          const result = await mod.handleCloudBaudBankFeedWebhook({
            method: req.method,
            url: `/api/finance/bank-feeds/webhook${req.url === '/' ? '' : req.url}`,
            headers: req.headers,
            rawBody,
            env,
          });
          res.statusCode = result.status;
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify(result.body));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, message: err?.message || 'Bank feed webhook middleware error' }));
        }
      });

      server.middlewares.use('/api/finance/bank-feeds', async (req, res, next) => {
        if (!req.url) return next();
        try {
          let body = null;
          if (req.method !== 'GET' && req.method !== 'HEAD') {
            const chunks = [];
            for await (const chunk of req) chunks.push(chunk);
            const raw = Buffer.concat(chunks).toString('utf8');
            if (raw.trim()) body = JSON.parse(raw);
          }
          const mod = await server.ssrLoadModule('/netlify/functions/bank-feeds.js');
          const result = await mod.handleCloudBaudBankFeedRequest({
            method: req.method,
            url: `/api/finance/bank-feeds${req.url === '/' ? '' : req.url}`,
            headers: req.headers,
            body,
            env,
          });
          res.statusCode = result.status;
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify(result.body));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, message: err?.message || 'Bank feeds API middleware error' }));
        }
      });

      server.middlewares.use('/api/finance', async (req, res, next) => {
        if (!req.url) return next();
        try {
          let body = null;
          if (req.method !== 'GET' && req.method !== 'HEAD') {
            const chunks = [];
            for await (const chunk of req) chunks.push(chunk);
            const raw = Buffer.concat(chunks).toString('utf8');
            if (raw.trim()) body = JSON.parse(raw);
          }
          const result = await handleFinanceRequest({
            method: req.method,
            url: `/api/finance${req.url === '/' ? '' : req.url}`,
            headers: req.headers,
            body,
            env,
          });
          res.statusCode = result.status;
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify(result.body));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, message: err?.message || 'Finance API middleware error' }));
        }
      });

      server.middlewares.use('/api/ai/chat', async (req, res, next) => {
        if (!req.url) return next();
        try {
          let body = null;
          if (req.method !== 'GET' && req.method !== 'HEAD') {
            const chunks = [];
            for await (const chunk of req) chunks.push(chunk);
            const raw = Buffer.concat(chunks).toString('utf8');
            if (raw.trim()) body = JSON.parse(raw);
          }
          const mod = await server.ssrLoadModule('/netlify/functions/ai-chat.js');
          const result = await mod.handleAiChatRequest({
            method: req.method,
            url: `/api/ai/chat${req.url === '/' ? '' : req.url}`,
            headers: req.headers,
            body,
            env,
          });
          res.statusCode = result.status;
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify(result.body));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err?.message || 'AI Chat API middleware error' }));
        }
      });

      server.middlewares.use('/api/ai/recruiter-chat', async (req, res, next) => {
        if (!req.url) return next();
        try {
          let body = null;
          if (req.method !== 'GET' && req.method !== 'HEAD') {
            const chunks = [];
            for await (const chunk of req) chunks.push(chunk);
            const raw = Buffer.concat(chunks).toString('utf8');
            if (raw.trim()) body = JSON.parse(raw);
          }
          const mod = await server.ssrLoadModule('/netlify/functions/recruiter-chat.js');
          const result = await mod.handleRecruiterChatRequest({
            method: req.method,
            url: `/api/ai/recruiter-chat${req.url === '/' ? '' : req.url}`,
            headers: req.headers,
            body,
            env,
          });
          res.statusCode = result.status;
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify(result.body));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: err?.message || 'Recruiter Chat API middleware error' }));
        }
      });
    },
  };
}

function synolicResolverPlugin() {
  const extensions = ['.tsx', '.ts', '.jsx', '.js'];
  const resolveWithExt = (basePath) => {
    for (const ext of extensions) {
      const p = basePath + ext;
      if (fs.existsSync(p)) return p;
    }
    for (const ext of extensions) {
      const p = path.join(basePath, 'index' + ext);
      if (fs.existsSync(p)) return p;
    }
    if (fs.existsSync(basePath) && fs.statSync(basePath).isFile()) return basePath;
    return null;
  };

  return {
    name: 'synolic-resolver',
    enforce: 'pre',
    resolveId(source, importer) {
      if (!source) return null;

      // Handle raw src/components/ui paths that don't exist
      const normalizedSource = source.replace(/\\/g, '/');
      if (normalizedSource.includes('src/components/ui/')) {
        const name = normalizedSource.split('src/components/ui/')[1];
        const candidateBases = [
          path.resolve(__dirname, 'src/shared/ui', name),
          path.resolve(__dirname, '../Synolic.Core/shared/components/ui', name),
          path.resolve(__dirname, '../Synolic.Core/shared/components', name),
          path.resolve(__dirname, '../Synolic.Core/frontend/components/ui', name),
        ];
        for (const base of candidateBases) {
          const res = resolveWithExt(base);
          if (res) return res;
        }
      }

      // Handle raw src/shared/ui paths that might actually be in src/shared/components
      if (normalizedSource.includes('src/shared/ui/')) {
        const name = normalizedSource.split('src/shared/ui/')[1];
        const candidateBases = [
          path.resolve(__dirname, 'src/shared/ui', name),
          path.resolve(__dirname, 'src/shared/components', name),
          path.resolve(__dirname, '../Synolic.Core/shared/components/ui', name),
          path.resolve(__dirname, '../Synolic.Core/shared/components', name),
        ];
        for (const base of candidateBases) {
          const res = resolveWithExt(base);
          if (res) return res;
        }
      }

      if (source.startsWith('@/components/ui/') || source.startsWith('@/shared/ui/') || source.startsWith('@/ui/')) {
        const name = source.replace(/^@\/(components\/ui|shared\/ui|ui)\//, '');
        const candidateBases = [
          path.resolve(__dirname, 'src/shared/ui', name),
          path.resolve(__dirname, 'src/shared/components', name),
          path.resolve(__dirname, '../Synolic.Core/shared/components/ui', name),
          path.resolve(__dirname, '../Synolic.Core/shared/components', name),
          path.resolve(__dirname, '../Synolic.Core/frontend/components/ui', name),
          path.resolve(__dirname, 'src/components/ui', name),
        ];
        for (const base of candidateBases) {
          const res = resolveWithExt(base);
          if (res) return res;
        }
      }

      if (source.startsWith('@/shared/components/')) {
        const sub = source.replace('@/shared/components/', '');
        const candidateBases = [
          path.resolve(__dirname, 'src/shared/components', sub),
          path.resolve(__dirname, 'src/shared/ui', sub),
          path.resolve(__dirname, '../Synolic.Core/shared/components', sub),
        ];
        for (const base of candidateBases) {
          const res = resolveWithExt(base);
          if (res) return res;
        }
      }

      const isSynolicImporter = importer && importer.toLowerCase().includes('synolic.core');
      if (isSynolicImporter && source.startsWith('@/')) {
        const sub = source.replace(/^@\//, '');
        const synolicBases = [
          path.resolve(__dirname, '../Synolic.Core/frontend', sub),
          path.resolve(__dirname, '../Synolic.Core/shared', sub),
          path.resolve(__dirname, '../Synolic.Core/shared/components', sub),
          path.resolve(__dirname, '../Synolic.Core/shared/components/ui', sub),
          path.resolve(__dirname, 'src', sub),
          path.resolve(__dirname, 'src/shared/ui', sub.replace(/^components\/ui\//, '')),
          path.resolve(__dirname, 'src/shared/components', sub.replace(/^components\/ui\//, '')),
          path.resolve(__dirname, 'src/shared/lib', sub.replace(/^lib\//, '')),
        ];
        for (const base of synolicBases) {
          const res = resolveWithExt(base);
          if (res) return res;
        }
        return null;
      }

      if (source === '@/context/ContentContext' || source === '@/contexts/ContentContext' || source.includes('context/ContentContext')) {
        return path.resolve(__dirname, 'src/shared/contexts/ContentContext.jsx');
      }

      return null;
    },
  };
}

function smartUiResolver() {
  const extensions = ['.tsx', '.jsx', '.ts', '.js'];
  return {
    name: 'smart-ui-resolver',
    enforce: 'pre',
    resolveId(source) {
      if (source.startsWith('@/components/ui/')) {
        const name = source.replace('@/components/ui/', '');
        const candidateBases = [
          path.resolve(__dirname, 'src/shared/ui', name),
          path.resolve(__dirname, 'src/shared/components', name),
          path.resolve(__dirname, '../Synolic.Core/shared/components/ui', name),
          path.resolve(__dirname, '../Synolic.Core/shared/components', name),
          path.resolve(__dirname, '../Synolic.Core/frontend/components/ui', name),
          path.resolve(__dirname, 'src/components/ui', name),
        ];
        for (const base of candidateBases) {
          for (const ext of extensions) {
            const p = base + ext;
            if (fs.existsSync(p)) return p;
          }
          if (fs.existsSync(base) && fs.statSync(base).isFile()) return base;
        }
        return null;
      }
      return null;
    }
  };
}

// PORTAL + COLLABORATION + ALL WORKSPACES (except finance isolated) - 17117
export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, __dirname, '');
  const devBootId = command === 'serve' ? (process.env.SYNOLIC_DEV_BOOT_ID ||= `vite-dev-${Date.now()}`) : '';
  return {
    define: { __APP_VERSION__: JSON.stringify('0.0.2'), __BUILD_TIME__: JSON.stringify(new Date().toISOString()), __SYNOLIC_DEV_BOOT_ID__: JSON.stringify(devBootId), 'process.env': {} },
    plugins: [cloudbaudNavApiPlugin(env), smartUiResolver(), tailwindcss(), react(), synolicResolverPlugin()],
    resolve: {
      dedupe: ['react', 'react-dom', 'react-resizable-panels', 'lucide-react'],
      alias: [
        { find: 'react-resizable-panels', replacement: path.resolve(__dirname, 'node_modules/react-resizable-panels') },
        { find: 'react', replacement: path.resolve(__dirname, 'node_modules/react') },
        { find: 'react-dom', replacement: path.resolve(__dirname, 'node_modules/react-dom') },
        { find: '@/components/ui', replacement: path.resolve(__dirname, 'src/shared/ui') },
        { find: '@/shared/components', replacement: path.resolve(__dirname, 'src/shared/components') },
        { find: '@/shared/ui', replacement: path.resolve(__dirname, 'src/shared/ui') },
        { find: '@/components/common', replacement: path.resolve(__dirname, 'src/components/common') },
        { find: '@/components/home', replacement: path.resolve(__dirname, 'src/components/home') },
        { find: '@/components', replacement: path.resolve(__dirname, 'src/components') },
        { find: '@/lib', replacement: path.resolve(__dirname, 'src/shared/lib') },
        { find: '@/context', replacement: path.resolve(__dirname, 'src/shared/contexts') },
        { find: '@/contexts', replacement: path.resolve(__dirname, 'src/shared/contexts') },
        { find: '@/workspace', replacement: path.resolve(__dirname, 'src/workspace') },
        { find: '@/collaboration', replacement: path.resolve(__dirname, 'src/collaboration') },
        { find: '@/shared', replacement: path.resolve(__dirname, 'src/shared') },
        { find: /^synolic\.core\/blueprints$/, replacement: path.resolve(__dirname, '../Synolic.Core/lib/blueprints.ts') },
        { find: /^synolic\.core\/finance$/, replacement: path.resolve(__dirname, '../Synolic.Core/lib/finance.ts') },
        { find: /^synolic\.core\/finance-server$/, replacement: path.resolve(__dirname, '../Synolic.Core/lib/finance-server.ts') },
        { find: /^synolic\.core\/ai$/, replacement: path.resolve(__dirname, '../Synolic.Core/lib/ai.ts') },
        { find: /^synolic\.core\/auth$/, replacement: path.resolve(__dirname, '../Synolic.Core/lib/auth.ts') },
        { find: /^synolic\.core\/footer$/, replacement: path.resolve(__dirname, '../Synolic.Core/lib/footer.ts') },
        { find: /^synolic\.core\/search$/, replacement: path.resolve(__dirname, '../Synolic.Core/lib/search.ts') },
        { find: /^synolic\.core\/typography\.css$/, replacement: path.resolve(__dirname, '../Synolic.Core/lib/10-clients/web-app/src/styles/typography.css') },
        { find: /^synolic\.core\/typography$/, replacement: path.resolve(__dirname, '../Synolic.Core/lib/typography.ts') },
        { find: 'synolic.core', replacement: path.resolve(__dirname, '../Synolic.Core/frontend') },
        { find: 'src', replacement: path.resolve(__dirname, 'src') },
        { find: '@', replacement: path.resolve(__dirname, 'src') },
      ],
      extensions: ['.js', '.jsx', '.ts', '.tsx', '.json'],
    },
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'react/jsx-dev-runtime', 'react-helmet-async', 'lucide-react'],
      exclude: ['synolic.core', '@synolic/core'],
    },
    ssr: {
      noExternal: ['synolic.core', '@synolic/core'],
    },
    server: { 
      port: 17117, 
      strictPort: true, 
      host: true,
      fs: {
        allow: [__dirname, path.resolve(__dirname, '../Synolic.Core')]
      }
    },
  };
});
