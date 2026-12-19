# Inbox Pipeline Agent Fleet (`cbdc-pipeline-orchestrator`)

CloudBaud's end-to-end Agentic AI pipeline for the Unified Inbox. Six namesake stage agents plus an orchestrator scan email folders read-only, propose stage transitions with human-in-the-loop review, and move approved messages into their namesake folders (`Prospects`, `Qualify`, `Develop`, `Solution`, `Proof`, `Applied`, plus `Rejected`).

## Agent Roster

| `id` | Agent Name | Registry Slug | Default Source Folders | Target Folder | Purpose |
|---|---|---|---|---|---|
| `all` | Inbox Pipeline Orchestrator | `cbdc-pipeline-orchestrator` | `INBOX`, `Prospects`, `Qualify`, `Develop`, `Solution`, `Proof` | Namesake stage folder | Runs down the full list (`Rejected -> Proof -> Solution -> Develop -> Qualify -> Applied -> Prospects`) and skips no-op moves. |
| `prospector` | Prospector Agent | `cbdc-agent-prospector` | `INBOX` | `Prospects` | Identifies genuine job, recruiter, staffing, or consulting/advisory opportunities (FTE, Contract, C2C, 1099, W2, Advisory). |
| `qualifier` | Qualifier Agent | `cbdc-agent-qualifier` | `Prospects`, `INBOX` | `Qualify` | Identifies rate/comp/budget confirmations, RTR requests, BANT/timeline checks, and contract terms. |
| `developer` | Developer Agent | `cbdc-agent-developer` | `Qualify`, `INBOX` | `Develop` | Identifies client submissions, hiring manager reviews, discovery calls, and requirements deep-dives. |
| `solutioner` | Solutioner Agent | `cbdc-agent-solutioner` | `Develop`, `INBOX` | `Solution` | Identifies scheduled interviews, technical/architecture rounds, live demos, and tailored proposal reviews. |
| `prover` | Prover Agent | `cbdc-agent-prover` | `Solution`, `INBOX` | `Proof` | Identifies final-round feedback, reference/background checks, POC validations, offers, and SOW/MSA negotiations. |
| `applicant` | Applicant Agent | `cbdc-agent-applicant` | `INBOX`, `Prospects` | `Applied` | Identifies direct application confirmations and ATS receipts (Workday, Greenhouse, Lever, Ashby, iCIMS, LinkedIn). |

## Hybrid Inference Cascade
1. **Gemini Flash** (when `GEMINI_API_KEY` or `GOOGLE_AI_API_KEY` is configured on the server)
2. **Local Ollama** (when `OLLAMA_BASE_URL` / `VITE_OLLAMA_BASE_URL` / `http://127.0.0.1:11434` is reachable)
3. **Deterministic rules fallback** (`classifyEmailForAgentByRules`)

## Guardrails
- **Human-in-the-loop**: No emails are moved or mutated during `scan`; moves happen only after explicit approval in `apply`.
- **Read-only scan**: Multi-folder Hostinger IMAP downloads never add the `\Seen` flag.
- **No-op move prevention**: If an email is already in its target folder, `should_move` is `false`.
- **Rejection safety**: Rejections route to `Rejected` and update existing `job_prospect` records if present, without creating spurious prospects for unrelated rejection notices.
- **Append-only audit**: Every `scan` and `apply` run appends an idempotent event (`pipeline_agent.scan_completed`, `pipeline_agent.apply_completed`) to `saas.events`.
- **Folder-qualified UIDs**: UI IDs and triage keys include the IMAP folder path so moved UIDs never collide across folders.

## API Contract (`/api/job-agent`)
- `GET /api/job-agent` — Returns orchestrator metadata, full `agents` roster, and runtime engine status (admin Hub JWT required).
- `POST /api/job-agent { action: "scan", agent_id?, provider, mailbox?, account?, folder?, limit?, ids?, includeAlreadyTriaged? }` — Multi-folder scan returning classified proposals with `should_move`, `agent_id`, `agent_name`, `current_stage`, and `countsByStage`.
- `POST /api/job-agent { action: "apply", agent_id?, provider, mailbox?, decisions: [...] }` — Executes Hostinger IMAP folder moves (auto-creating target folders if missing) and upserts `email_triage` + `job_prospect` rows with stage timestamps in Spoke.
