---
name: create_job_application_workspace
description: Whenever the user is applying for a job role, creates a custom recruiter-facing workspace under /apply/<company-role-slug> inside the Synolic/CloudBaud WorkspaceLayout (preserving all menu rails) backed strictly by Supabase (Synolic Hub canonical recruiter role + CBDC Spoke saas.entities), with a tailored 2-page PDF resume, interactive Q&A/notes, and interview scheduling.
---

# Create Job Application Workspace Skill

## When to Use

Activate this skill whenever Jishnu says he is applying for a job, shares a job description (JD), or asks to prepare a recruiter link/resume for a specific role.

## Core Requirements (Strictly Supabase — Zero Hardcoding)

1. **Canonical Synolic Role (`recruiter`):**
   - Roles are standardized in Synolic Hub Supabase (`udm.entities`, `app_slug = 'synolic-hub'`, `entity_type = 'role'`, `slug = 'recruiter'`). Never hardcode role catalogs or job application arrays in frontend JS.
2. **Preserve the Workspace Menu Rails:**
   - Every recruiter workspace renders inside `WorkspaceLayout` (`/apply/:roleSlug` in `src/App.jsx`) so the recruiter sees the full Synolic | CloudBaud workspace shell and menu rails, while remaining publicly accessible with zero login friction and `<meta name="robots" content="noindex, nofollow">`.
3. **Tailored 2-Page ATS-Friendly Resume PDF:**
   - Generate a crisp, 2-page PDF resume tailored specifically to the target JD (no stale cover letters or unrelated role names; only factual experience from Jishnu's resume).
   - Save the PDF to `public/resumes/Jishnu_Nath_<Role>_<Company>.pdf` using Playwright Chromium HTML-to-PDF rendering.
   - Visually inspect every page of the generated PDF with `read_file` to verify clean 2-page pagination and zero formatting glitches.
4. **Upsert into CBDC Spoke Supabase (`saas.entities`):**
   - Upsert two records in CBDC Spoke Supabase (`saas.entities`, `app_slug = 'cloudbaud'`, `slug = '<company-role-slug>'`):
     1. `entity_type = 'workspace'` (with `data.workspace_kind = 'job_application'`, `data.route = '/apply/<slug>'`, `data.allowed_roles = ['recruiter', 'app_admin', 'app_owner', 'sys_admin']`, `data.required_role = 'recruiter'`, plus full role metadata) — automatically surfaces in `WorkspaceSwitcher`, `HomeL3Rail`, and `WorkspaceDashboard` Quick Launch.
     2. `entity_type = 'job_application'` (public-read catalog entity consumed by `RecruiterWorkspacePage.jsx` via `/api/entities?entity_type=job_application`) containing `company`, `roleTitle`, `department`, `resumeUrl`, `resumeFilename`, `headline`, `quickMetrics` (4 items), `highlights` (4 JD-aligned areas), and `faq` (3 concise recruiter Q&As).
   - Also insert a `member_of` (`metadata: { access: 'owner' }`) relationship in CBDC Spoke `saas.relationships` linking Jishnu's account (`acct-jish-nath-cloudbaud-com`) to the new `workspace` entity so it appears in **Settings → Profile & Roles → View As** (`Owned workspace` dropdown).
   - Also upsert a linked Sales Pipeline **`deal`** entity (`entity_type = 'deal'`, `slug = 'deal-<company-role-slug>'`, `data.stage = 'qualify'` for inbound recruiter leads, `data.workspace_slug = '<slug>'`, `data.source = 'LinkedIn Recruiter'`) and a `tracks_deal` relationship in `saas.relationships` linking the `workspace` → `deal`. Copying/sending the invite link as admin automatically advances the deal from **`qualify` → `develop`** in Supabase, while keeping all Sales data strictly hidden from recruiters.
5. **Branded Cover Letter Recruiter Invitation (Zero Hardcoding):**
   - Candidate profile photo, QR code, sidebar colors, name, title, address, phone, email, LinkedIn, website, GitHub, and citizenship are stored strictly in CBDC Spoke Supabase (`saas.entities`, `entity_type = 'candidate_profile'`, `slug = 'jishnu-nath'`, public-read via `/api/entities?entity_type=candidate_profile`). Never hardcode candidate contact details or image paths in frontend JS.
   - The **Cover Letter** L3 item under **Application** (`recruiter_app_cover_letter`, `?tab=cover-letter`) opens in a 2-panel split editor (left = parameterized form for Role, Recruiter Name, optional Company, Date; right = live Page-1 Document Preview via `CoverLetterDocument.jsx`), and `RecruiterInviteModal.jsx` uses the exact same Supabase-hydrated template.
6. **Verify & Return Shareable Links:**
   - Run `.\node_modules\.bin\vite build` to verify the production bundle compiles cleanly.
   - Provide both the local preview link (`http://localhost:17117/apply/<slug>`) and the production URL (`https://cloudbaud.com/apply/<slug>`), plus the path to the generated PDF.
