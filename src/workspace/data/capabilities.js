import {
    Database,
    Cpu,
    Code,
    Cloud,
    Target,
    Smartphone,
    Shield,
    Zap
} from 'lucide-react';
import {
    AI_ENGINEERING_SUBCAPS,
    ENGINEERING_PILLAR_ENTRIES,
    FULL_STACK_SUBCAPS,
} from './engineeringCapabilities';

const baseTechnicalCapabilities = [
    {
        id: 'data-engineering',
        slug: 'data-engineering',
        icon: Database,
        title: 'Data Engineering',
        description: 'Microsoft Fabric, Azure Databricks, Snowflake, PostgreSQL, Spark Streaming, and governed Lakehouse pipelines',
        infographic: '/infographic-database.png',
        bootcampTrack: {
            name: 'Data Engineering',
            credentials: 'Microsoft Fabric DP-700 / AI-300 + CompTIA Data+',
            url: 'https://seattle-technical.com',
        },
        capabilities: [
            {
                slug: 'microsoft-fabric',
                text: 'Microsoft Fabric',
                title: 'Microsoft Fabric & OneLake Implementation',
                description: 'End-to-end analytics platform unifying Data Engineering, Data Factory, Synapse Data Science, and Power BI Direct Lake on a single OneLake foundation.',
                image: '/infographic-fabric-neon.png',
                stack: ['Microsoft Fabric', 'OneLake', 'Delta Parquet', 'Direct Lake', 'PySpark', 'Power BI'],
                features: [
                    { title: 'OneLake Architecture', description: 'Single logical data lake with OneLake Shortcuts eliminating duplicate ETL copies across Azure, AWS S3, and GCS.' },
                    { title: 'Direct Lake Analysis', description: 'Sub-second Power BI reporting by loading Delta Parquet directly from OneLake without import refresh latency.' },
                    { title: 'Unified Governance', description: 'Purview sensitivity labels, workspace-level RBAC, and medallion promotion pipelines across Dev/Test/Prod.' }
                ],
                architecture: {
                    summary: 'Medallion Lakehouse (Bronze -> Silver -> Gold) over OneLake Delta tables with Direct Lake semantic models.',
                    stages: [
                        { step: 'Ingest (Bronze)', detail: 'Data Factory Copy Activity + OneLake Shortcuts land raw JSON/CSV/SQL feeds into immutable Delta tables.' },
                        { step: 'Refine (Silver)', detail: 'PySpark notebooks apply schema enforcement, deduplication, PII masking, and SCD Type 2 history.' },
                        { step: 'Serve (Gold)', detail: 'Curated star-schema Delta tables power Direct Lake semantic models and Copilot/AI agents with zero import lag.' }
                    ],
                    snippetTitle: 'fabric_medallion_silver.py',
                    snippet: `df_silver = (\n  spark.read.table("bronze.raw_events")\n    .dropDuplicates(["event_id"])\n    .withColumn("ingested_at", F.current_timestamp())\n)\ndf_silver.write.format("delta").mode("merge").saveAsTable("silver.clean_events")`
                },
                outcomes: [
                    { metric: '8x', label: 'Faster semantic model refresh via Direct Lake vs. scheduled Import' },
                    { metric: '60%', label: 'Reduction in storage duplication using OneLake Shortcuts' },
                    { metric: '99.95%', label: 'Pipeline SLA across 40+ daily enterprise data feeds' }
                ],
                caseStudy: {
                    title: 'Enterprise Lakehouse Consolidation on Microsoft Fabric',
                    challenge: 'Siloed SQL Server marts, duplicated Azure Data Lake folders, and 4-hour Power BI import refresh windows.',
                    solution: 'Consolidated 14 departmental pipelines onto OneLake Medallion tables with PySpark notebooks and Direct Lake semantic models.',
                    result: 'Cut reporting latency from 4 hours to under 3 minutes and retired 3 redundant ETL servers.'
                }
            },
            {
                slug: 'fabric-pipelines',
                text: 'Data Factory & Pipelines',
                title: 'Fabric Data Factory & Orchestration Pipelines',
                description: 'Metadata-driven ingestion and orchestration pipelines combining Fabric Data Factory, dbt, and event-triggered workflows.',
                image: '/infographic-fabric-neon.png',
                stack: ['Fabric Data Factory', 'Azure Data Factory', 'dbt', 'REST / Graph APIs', 'Git CI/CD'],
                features: [
                    { title: 'Metadata-Driven Ingestion', description: 'Control-table architecture onboarding new SaaS/SQL sources in minutes without writing repetitive pipelines.' },
                    { title: 'Incremental Watermarking', description: 'High-watermark and CDC checkpoints prevent full-table reloads and keep CU consumption predictable.' },
                    { title: 'Resilient Alerting & Retries', description: 'Idempotent runs with exponential backoff, dead-letter capture, and Teams/Webhook failure alerts.' }
                ],
                architecture: {
                    summary: 'Parameter-driven parent/child orchestration pulling config from a central control registry.',
                    stages: [
                        { step: 'Control Registry', detail: 'Stores source connection metadata, watermark columns, target Bronze tables, and SLA thresholds.' },
                        { step: 'Parallel Workers', detail: 'ForEach batches copy data concurrently with automatic throttling and schema-drift capture.' },
                        { step: 'Audit & Lineage', detail: 'Every run logs row counts, duration, and watermark advancement to an append-only audit log.' }
                    ],
                    snippetTitle: 'control_manifest.json',
                    snippet: `{\n  "source": "erp_sql.orders",\n  "mode": "incremental",\n  "watermark_col": "updated_at",\n  "target_table": "bronze.erp_orders"\n}`
                },
                outcomes: [
                    { metric: '15 min', label: 'Time to onboard a new SQL/API table via metadata config' },
                    { metric: '72%', label: 'Less pipeline maintenance overhead vs. hand-coded jobs' },
                    { metric: '0', label: 'Duplicate rows across retry/replay runs via idempotent merges' }
                ],
                caseStudy: {
                    title: 'Metadata-Driven Ingestion for Multi-ERP Consolidation',
                    challenge: '120+ tables across 4 regional ERPs required constant manual pipeline edits whenever columns changed.',
                    solution: 'Built a single parameterized Fabric Data Factory framework with automated schema evolution and watermark tracking.',
                    result: 'Reduced 120 bespoke pipelines down to 3 reusable templates with full run observability.'
                }
            },
            {
                slug: 'unity-catalog-governance',
                text: 'Databricks governance',
                title: 'Databricks Unity Catalog Governance',
                description: 'Unified data and AI governance across workspaces, enforcing row/column security, automated lineage, and HIPAA/GDPR/SOC2 compliance.',
                image: '/infographic-database.png',
                stack: ['Databricks Unity Catalog', 'Delta Sharing', 'Azure Entra ID', 'Row/Column Masks', 'System Tables'],
                features: [
                    { title: 'Fine-Grained Access Control', description: 'Row-level security filters and dynamic PII column masking bound directly to Entra ID / Okta groups.' },
                    { title: 'End-to-End Lineage', description: 'Automated column-level lineage across notebooks, SQL warehouses, dashboards, and ML models.' },
                    { title: 'Auditable Compliance', description: 'System tables feed real-time access audits, cost attribution, and data classification policies.' }
                ],
                architecture: {
                    summary: 'Three-level namespace (Catalog -> Schema -> Table/Volume/Model) governed centrally across all Databricks workspaces.',
                    stages: [
                        { step: 'Identity Federation', detail: 'SCIM sync maps corporate Entra ID groups into Unity Catalog account-level principals.' },
                        { step: 'Policy Enforcement', detail: 'SQL masking functions redact SSN/email/PHI dynamically at query time based on caller role.' },
                        { step: 'Governance Audit', detail: 'system.access.audit and system.billing.usage stream into FinOps and compliance dashboards.' }
                    ],
                    snippetTitle: 'unity_catalog_mask.sql',
                    snippet: `CREATE FUNCTION gov.mask_email(val STRING)\nRETURN CASE WHEN is_member('pii_readers') THEN val\n            ELSE concat('***@', split(val, '@')[1]) END;\nALTER TABLE gold.customers ALTER COLUMN email SET MASK gov.mask_email;`
                },
                outcomes: [
                    { metric: '100%', label: 'Column-level lineage coverage across Gold tables and BI assets' },
                    { metric: '1-click', label: 'Audit-ready access reports for SOC2 / HIPAA reviews' },
                    { metric: '45%', label: 'Faster workspace onboarding via inherited catalog grants' }
                ],
                caseStudy: {
                    title: 'Zero-Trust Lakehouse Governance for Regulated Analytics',
                    challenge: 'Legacy Hive metastore lacked column-level masking and cross-workspace auditability.',
                    solution: 'Migrated 600+ Delta tables to Unity Catalog with dynamic PII masking and automated Entra ID group sync.',
                    result: 'Passed external compliance audit with zero findings and enabled safe self-service analytics.'
                }
            },
            {
                slug: 'spark-performance-tuning',
                text: 'Spark performance tuning',
                title: 'Apache Spark & Databricks Performance Tuning',
                description: 'Deep execution-plan optimization of Apache Spark jobs to cut runtime, eliminate OOM failures, and slash cluster DBU spend.',
                image: '/infographic-database.png',
                stack: ['Apache Spark', 'Photon Engine', 'Adaptive Query Execution (AQE)', 'Delta Liquid Clustering', 'PySpark'],
                features: [
                    { title: 'Shuffle & Join Optimization', description: 'Broadcast hash joins, AQE skew join handling, and Liquid Clustering to minimize expensive network shuffle.' },
                    { title: 'Memory & Spill Elimination', description: 'Right-sizing executor cores/memory and eliminating disk spill and GC pauses in wide transformations.' },
                    { title: 'Photon & Cost Tuning', description: 'Benchmarking Photon vs. standard runtimes and Spot/autoscaling policies for optimal price-performance.' }
                ],
                architecture: {
                    summary: 'Profile-first tuning loop using Spark UI DAGs, Ganglia/metrics, and Delta table layout optimization.',
                    stages: [
                        { step: 'DAG & Stage Profiling', detail: 'Identify skewed tasks, shuffle read/write hotspots, and unnecessary Python UDF serialization.' },
                        { step: 'Layout & Query Rewrite', detail: 'Replace Python UDFs with native Spark SQL / Pandas UDFs; enable AQE + Liquid Clustering.' },
                        { step: 'Compute Right-Sizing', detail: 'Match worker families (memory vs. storage optimized) and auto-termination policies to workload shape.' }
                    ],
                    snippetTitle: 'spark_aqe_config.py',
                    snippet: `spark.conf.set("spark.sql.adaptive.enabled", "true")\nspark.conf.set("spark.sql.adaptive.skewJoin.enabled", "true")\nspark.conf.set("spark.sql.shuffle.partitions", "auto")`
                },
                outcomes: [
                    { metric: '68%', label: 'Average reduction in nightly batch job runtime' },
                    { metric: '52%', label: 'Lower monthly Databricks DBU + cloud VM spend' },
                    { metric: '0', label: 'Out-of-memory executor crashes after skew remediation' }
                ],
                caseStudy: {
                    title: 'Cutting a 6-Hour Nightly PySpark Pipeline to 38 Minutes',
                    challenge: 'Severe key skew and row-by-row Python UDFs caused nightly SLA misses and $18k/mo in cluster spend.',
                    solution: 'Vectorized transforms into native Spark SQL, enabled AQE skew joins, and applied Delta Liquid Clustering.',
                    result: 'Runtime dropped from 6h 10m to 38m and monthly compute costs fell by 58%.'
                }
            },
            {
                slug: 'cluster-troubleshooting',
                text: 'Cluster troubleshooting',
                title: 'Distributed Cluster Troubleshooting & SRE',
                description: 'Rapid root-cause diagnosis and permanent remediation for failing Databricks, Spark, and cloud compute clusters.',
                image: '/infographic-database.png',
                stack: ['Databricks', 'Spark UI', 'Driver/Executor Logs', 'Ganglia', 'Azure Monitor / CloudWatch'],
                features: [
                    { title: 'Root Cause Analysis', description: 'Deep inspection of driver heap dumps, executor stderr, and shuffle fetch failures to isolate true bottlenecks.' },
                    { title: 'Configuration & Autoscaling', description: 'Hardening cluster policies, init scripts, spot-instance fallback, and pool warm-up times.' },
                    { title: 'Recovery & Checkpointing', description: 'Idempotent retry design, structured streaming checkpoints, and automated incident runbooks.' }
                ],
                architecture: {
                    summary: 'Observability-backed incident triage from log ingestion to policy-enforced cluster guardrails.',
                    stages: [
                        { step: 'Telemetry Capture', detail: 'Centralize Spark event logs, JVM GC traces, and cloud VM preemption events.' },
                        { step: 'Isolate & Reproduce', detail: 'Pinpoint driver OOM (collect/broadcast) vs. executor spill vs. external API throttling.' },
                        { step: 'Guardrail Rollout', detail: 'Encode fixes into Databricks Cluster Policies so regressions cannot re-enter production.' }
                    ],
                    snippetTitle: 'cluster_policy_guardrail.json',
                    snippet: `{\n  "autotermination_minutes": { "type": "range", "maxValue": 30 },\n  "spark_conf.spark.sql.adaptive.enabled": { "type": "fixed", "value": "true" }\n}`
                },
                outcomes: [
                    { metric: '< 15m', label: 'Mean time to isolate recurring Spark/cluster failures' },
                    { metric: '94%', label: 'Drop in on-call pages after cluster policy standardization' },
                    { metric: '3x', label: 'Faster cluster startup via warm instance pools' }
                ],
                caseStudy: {
                    title: 'Stabilizing Production Spark Clusters Under 10x Traffic Spikes',
                    challenge: 'Random executor losses and driver OOMs broke morning executive dashboards twice a week.',
                    solution: 'Removed unbounded .collect() calls, configured spot fallback to on-demand, and enforced cluster memory policies.',
                    result: 'Achieved 90 consecutive days of zero morning pipeline failures.'
                }
            },
            {
                slug: 'sql-delta-migration',
                text: 'SQL → Delta migration',
                title: 'Legacy SQL Warehouse to Delta Lake Migration',
                description: 'Zero-downtime modernization from SQL Server, Oracle, or Teradata warehouses into open, ACID-compliant Delta Lakehouses.',
                image: '/infographic-database.png',
                stack: ['Delta Lake', 'SQL Server / Oracle', 'Databricks SQL', 'dbt', 'Data Parity Reconciliation'],
                features: [
                    { title: 'Automated Parity Validation', description: 'Row-count, checksum, and aggregate reconciliation between legacy SQL and Delta Gold tables.' },
                    { title: 'Schema Evolution & Time Travel', description: 'Safe schema drift handling plus point-in-time rollback and auditability via Delta transaction logs.' },
                    { title: 'Phased Cutover Playbook', description: 'Dual-run shadow validation so downstream BI reports switch over with zero business disruption.' }
                ],
                architecture: {
                    summary: 'Strangler-fig migration moving ingestion first, then stored procedures to dbt/Spark SQL, then BI cutover.',
                    stages: [
                        { step: 'Inventory & Lineage', detail: 'Map stored procedures, views, and downstream BI dependencies into prioritized migration waves.' },
                        { step: 'Parallel Shadow Run', detail: 'Run legacy SQL and Delta Lake side-by-side with automated daily row/sum parity checks.' },
                        { step: 'Cutover & Decommission', detail: 'Repoint BI semantic models to Delta SQL Warehouses and archive legacy licenses.' }
                    ],
                    snippetTitle: 'delta_merge_upsert.sql',
                    snippet: `MERGE INTO gold.fact_orders t\nUSING silver.staged_orders s ON t.order_id = s.order_id\nWHEN MATCHED THEN UPDATE SET *\nWHEN NOT MATCHED THEN INSERT *;`
                },
                outcomes: [
                    { metric: '10x', label: 'Faster analytical queries using Delta + Liquid Clustering' },
                    { metric: '100%', label: 'Reconciled numeric parity prior to BI cutover' },
                    { metric: '55%', label: 'Lower TCO after retiring legacy enterprise SQL licenses' }
                ],
                caseStudy: {
                    title: 'Migrating 450 SQL Server Stored Procedures to Delta Lake',
                    challenge: 'Aging on-prem SQL Server warehouse hit storage and concurrency ceilings every month-end close.',
                    solution: 'Refactored stored procedures into modular dbt + Delta Lake pipelines with automated shadow-run parity tests.',
                    result: 'Month-end close reporting dropped from 9 hours to 25 minutes with zero reconciliation variances.'
                }
            },
            {
                slug: 'snowflake',
                text: 'Snowflake Data Cloud',
                title: 'Snowflake Data Cloud Architecture',
                description: 'Elastic multi-cluster warehousing, Snowpark Python/SQL pipelines, Dynamic Tables, and secure Zero-Copy Data Sharing on Snowflake.',
                image: '/infographic-database.png',
                stack: ['Snowflake', 'Snowpark', 'Dynamic Tables', 'dbt', 'Snowpipe Streaming', 'Horizon Governance'],
                features: [
                    { title: 'Elastic Multi-Cluster Compute', description: 'Workload-isolated virtual warehouses with auto-suspend/resume and query acceleration.' },
                    { title: 'Zero-Copy Data Sharing', description: 'Live cross-account and partner data sharing without SFTP exports or storage duplication.' },
                    { title: 'Modern Governance & FinOps', description: 'Tag-based masking policies, row access policies, and resource monitors preventing runaway credit burn.' }
                ],
                architecture: {
                    summary: 'Workload-isolated Snowflake warehouses (Ingest / Transform / BI / AI) with dbt + Dynamic Tables.',
                    stages: [
                        { step: 'Continuous Ingest', detail: 'Snowpipe Streaming and External Stages land events into Raw schemas in seconds.' },
                        { step: 'Declarative Transform', detail: 'dbt models and Snowflake Dynamic Tables maintain incremental Silver/Gold layers.' },
                        { step: 'Governed Consumption', detail: 'Role-based warehouses with dynamic masking serve BI, Cortex AI, and external partner shares.' }
                    ],
                    snippetTitle: 'snowflake_dynamic_table.sql',
                    snippet: `CREATE OR REPLACE DYNAMIC TABLE gold.daily_revenue\n  TARGET_LAG = '5 minutes' WAREHOUSE = transform_wh\nAS SELECT date_trunc('day', ordered_at) AS day, SUM(amount) AS revenue\n   FROM silver.orders GROUP BY 1;`
                },
                outcomes: [
                    { metric: '42%', label: 'Snowflake credit savings via warehouse right-sizing & clustering' },
                    { metric: '5 min', label: 'End-to-end data freshness via Snowpipe + Dynamic Tables' },
                    { metric: '0', label: 'Data copies needed for external partner reporting shares' }
                ],
                caseStudy: {
                    title: 'Snowflake FinOps & Multi-Tenant Analytics Modernization',
                    challenge: 'Unbounded XL warehouses and unclustered tables drove $40k/mo in avoidable Snowflake credit spend.',
                    solution: 'Split workloads into right-sized auto-suspending warehouses, added clustering keys, and deployed resource monitors.',
                    result: 'Cut monthly credit consumption by 44% while improving p95 dashboard load times by 3x.'
                }
            },
            {
                slug: 'cloud-warehousing',
                text: 'Cloud Data Warehousing',
                title: 'Enterprise Cloud Data Warehousing (BigQuery, Synapse, Redshift)',
                description: 'Multi-cloud analytical warehouse architecture balancing query concurrency, partitioning/clustering, and predictable FinOps.',
                image: '/infographic-database.png',
                stack: ['BigQuery', 'Azure Synapse', 'Amazon Redshift', 'dbt', 'Apache Iceberg'],
                features: [
                    { title: 'Open Table Interoperability', description: 'Iceberg & Delta table layouts prevent cloud vendor lock-in while supporting multi-engine reads.' },
                    { title: 'Partitioning & Materialized Views', description: 'Date/tenant partitioning and pre-aggregated views keep p95 BI latency under 2 seconds.' },
                    { title: 'Predictable Cost Controls', description: 'Slot reservations, byte-scanned guardrails, and query-cost attribution by team.' }
                ],
                architecture: {
                    summary: 'Decoupled storage and compute warehouse tier feeding BI, reverse-ETL, and ML feature stores.',
                    stages: [
                        { step: 'Storage Foundation', detail: 'Columnar Parquet/Iceberg partitioned by event date and tenant key.' },
                        { step: 'Semantic Layer', detail: 'Single source of truth for KPI definitions shared across Power BI, Tableau, and Looker.' },
                        { step: 'FinOps Telemetry', detail: 'Automated weekly reports flagging expensive queries and unused tables.' }
                    ],
                    snippetTitle: 'partitioned_fact.sql',
                    snippet: `CREATE TABLE gold.fact_claims\nPARTITION BY DATE(claim_date)\nCLUSTER BY region_code, policy_tier\nAS SELECT * FROM silver.claims_enriched;`
                },
                outcomes: [
                    { metric: '< 1.8s', label: 'p95 executive dashboard query latency across 500M+ rows' },
                    { metric: '48%', label: 'Reduction in bytes scanned via partitioning + clustering' },
                    { metric: '1', label: 'Governed KPI semantic layer replacing conflicting spreadsheets' }
                ],
                caseStudy: {
                    title: 'Unified Enterprise KPI Warehouse Across 6 Business Units',
                    challenge: 'Each region calculated revenue and retention differently across local databases and Excel.',
                    solution: 'Architected a conformed cloud warehouse with dbt semantic metrics and automated freshness SLAs.',
                    result: 'Eliminated weekly KPI reconciliation meetings and cut board-pack prep from 3 days to 1 hour.'
                }
            },
            {
                slug: 'data-modeling',
                text: 'Data Modeling (Kimball & Vault)',
                title: 'Dimensional (Kimball) & Data Vault 2.0 Modeling',
                description: 'Pragmatic enterprise data modeling combining Data Vault 2.0 auditability in Silver with Kimball star schemas in Gold.',
                image: '/infographic-database.png',
                stack: ['Kimball Star Schema', 'Data Vault 2.0', 'SCD Type 2', 'dbt', 'Conformed Dimensions'],
                features: [
                    { title: 'Conformed Dimensions', description: 'Consistent Customer, Product, Account, and Calendar dimensions across Finance, Sales, and Ops.' },
                    { title: 'Full Historical Auditability', description: 'SCD Type 2 snapshots and Vault satellites preserve exact point-in-time business state.' },
                    { title: 'BI & AI-Ready Star Schemas', description: 'Clean fact/dimension grain makes both Power BI DAX and Text-to-SQL AI agents accurate.' }
                ],
                architecture: {
                    summary: 'Hybrid architecture: raw immutable staging -> Vault/normalized Silver -> Kimball Star Schema Gold.',
                    stages: [
                        { step: 'Business Keys (Hubs/Links)', detail: 'Decouple durable business keys from volatile source-system surrogate IDs.' },
                        { step: 'History (Satellites / SCD2)', detail: 'Track every attribute change with effective_from / effective_to timestamps.' },
                        { step: 'Star Marts (Facts & Dims)', detail: 'Expose clean, documented fact and dimension tables tuned for self-service BI and LLM SQL.' }
                    ],
                    snippetTitle: 'scd2_snapshot.sql',
                    snippet: `{% snapshot dim_customer_snapshot %}\n{{ config(target_schema='silver', unique_key='customer_id', strategy='check', check_cols=['tier','region']) }}\nSELECT * FROM {{ source('crm', 'customers') }}\n{% endsnapshot %}`
                },
                outcomes: [
                    { metric: '95%+', label: 'Text-to-SQL accuracy when AI agents query conformed Star Schemas' },
                    { metric: '100%', label: 'Point-in-time financial restatement auditability' },
                    { metric: '3x', label: 'Faster new report creation for business analysts' }
                ],
                caseStudy: {
                    title: 'Conformed Enterprise Model for Finance & Operations Reporting',
                    challenge: 'Nested JSON blobs and inconsistent joins caused analysts to write 400-line brittle SQL queries.',
                    solution: 'Designed a Kimball Gold layer backed by SCD Type 2 dbt snapshots and documented grain contracts.',
                    result: 'Cut average analyst query length by 75% and eliminated double-counting across finance reports.'
                }
            },
            {
                slug: 'kafka-event-hubs',
                text: 'Kafka & Event Hubs',
                title: 'Real-Time Event Streaming (Kafka & Azure Event Hubs)',
                description: 'High-throughput, fault-tolerant event backbones powering real-time analytics, operational triggers, and AI agent workflows.',
                image: '/infographic-database.png',
                stack: ['Apache Kafka', 'Azure Event Hubs', 'Confluent Schema Registry', 'Avro / Protobuf', 'Dead-Letter Queues'],
                features: [
                    { title: 'Schema Registry Enforcement', description: 'Backward-compatible Avro/Protobuf contracts prevent breaking downstream consumers.' },
                    { title: 'Partitioning & Ordering Guarantees', description: 'Entity-keyed partitioning preserves strict per-account/order event sequence at scale.' },
                    { title: 'Replayable Event Logs', description: 'Configurable retention and dead-letter topics allow safe consumer backfills and disaster recovery.' }
                ],
                architecture: {
                    summary: 'Schema-validated event mesh decoupling producers from analytical and operational consumers.',
                    stages: [
                        { step: 'Event Producers', detail: 'Microservices and IoT/SaaS webhooks publish typed domain events with idempotency keys.' },
                        { step: 'Event Backbone', detail: 'Partitioned Kafka / Event Hubs topics enforce Schema Registry validation and retention.' },
                        { step: 'Multi-Sink Consumers', detail: 'Stream processors land events into Delta/Iceberg Lakehouse AND trigger real-time alerts.' }
                    ],
                    snippetTitle: 'event_envelope.json',
                    snippet: `{\n  "event_id": "evt_98a1c",\n  "event_type": "claim.submitted",\n  "schema_version": "2.1",\n  "occurred_at": "2026-12-10T17:15:00Z"\n}`
                },
                outcomes: [
                    { metric: '< 250ms', label: 'p99 event ingestion latency at 50k+ events/sec' },
                    { metric: '0', label: 'Schema-breakage incidents after Schema Registry rollout' },
                    { metric: '99.99%', label: 'Delivery durability across multi-AZ broker clusters' }
                ],
                caseStudy: {
                    title: 'Real-Time Operational Event Backbone for Risk & Alerting',
                    challenge: 'Nightly batch files meant fraud and SLA breaches were discovered 24 hours too late.',
                    solution: 'Deployed Azure Event Hubs with Schema Registry and streaming sinks into Delta Lake and operational alerts.',
                    result: 'Reduced anomaly detection latency from 24 hours to under 5 seconds.'
                }
            },
            {
                slug: 'cdc-pipelines',
                text: 'Change Data Capture (CDC)',
                title: 'Change Data Capture (Debezium, ADF CDC & Lakeflow)',
                description: 'Low-impact, log-based CDC replicating operational PostgreSQL, SQL Server, and Oracle changes into the Lakehouse in near real time.',
                image: '/infographic-database.png',
                stack: ['Debezium', 'PostgreSQL WAL', 'SQL Server CDC', 'Delta MERGE', 'Kafka Connect'],
                features: [
                    { title: 'Zero Production Query Load', description: 'Reads database transaction logs (WAL/binlog) instead of running heavy polling SELECT queries.' },
                    { title: 'Deletes & Updates Captured', description: 'Preserves full insert/update/delete audit trail (including soft-delete tombstones) in Bronze.' },
                    { title: 'Exactly-Once Lakehouse Apply', description: 'Idempotent Delta/Snowflake MERGE pipelines handle out-of-order and replayed CDC batches.' }
                ],
                architecture: {
                    summary: 'Log-based CDC capture streaming row-level deltas into append-only Bronze and merged Silver tables.',
                    stages: [
                        { step: 'Log Reader', detail: 'Debezium / native CDC tails PostgreSQL WAL or SQL Server transaction logs with sub-second lag.' },
                        { step: 'Change Stream', detail: 'Publishes before/after row payloads plus LSN sequence numbers to durable topics.' },
                        { step: 'Lakehouse Apply', detail: 'Micro-batch MERGE applies latest LSN per primary key into Silver tables cleanly.' }
                    ],
                    snippetTitle: 'cdc_apply_silver.sql',
                    snippet: `MERGE INTO silver.accounts t\nUSING (SELECT * FROM bronze.accounts_cdc QUALIFY ROW_NUMBER() OVER (PARTITION BY id ORDER BY lsn DESC) = 1) s\nON t.id = s.id\nWHEN MATCHED AND s.op = 'd' THEN UPDATE SET is_active = false\nWHEN MATCHED THEN UPDATE SET *\nWHEN NOT MATCHED AND s.op != 'd' THEN INSERT *;`
                },
                outcomes: [
                    { metric: '< 10s', label: 'Source-to-Lakehouse replication lag without touching OLTP CPU' },
                    { metric: '80%', label: 'Drop in overnight OLTP database contention' },
                    { metric: '100%', label: 'Hard-delete capture preserved as soft-archived audit history' }
                ],
                caseStudy: {
                    title: 'Replacing Nightly Full-Table Dumps with WAL-Based CDC',
                    challenge: 'Nightly SELECT * extracts locked production PostgreSQL tables and caused customer timeouts.',
                    solution: 'Implemented Debezium WAL streaming into Delta Lake with automated LSN deduplication.',
                    result: 'Eliminated OLTP extract load completely and kept analytics fresh within 15 seconds.'
                }
            },
            {
                slug: 'spark-streaming',
                text: 'Spark Structured Streaming',
                title: 'Spark Structured Streaming & Stateful Pipelines',
                description: 'Production-grade micro-batch and continuous streaming pipelines with watermarks, stateful aggregations, and Delta Auto Loader.',
                image: '/infographic-database.png',
                stack: ['Spark Structured Streaming', 'Auto Loader', 'Delta Live Tables / Lakeflow', 'Watermarking', 'RocksDB State Store'],
                features: [
                    { title: 'Auto Loader Cloud Files', description: 'Incrementally ingests millions of new S3/ADLS files with schema inference and rescue columns.' },
                    { title: 'Late-Arriving Data Handling', description: 'Event-time watermarks and RocksDB state stores compute accurate rolling windows without OOMs.' },
                    { title: 'Flexible Trigger Modes', description: 'Switch seamlessly between continuous sub-second triggers and cost-efficient AvailableNow micro-batches.' }
                ],
                architecture: {
                    summary: 'Unified batch + streaming codebase using Structured Streaming and Delta checkpoints.',
                    stages: [
                        { step: 'Incremental Source', detail: 'Read from Kafka/Event Hubs or Auto Loader cloudFiles with schema evolution enabled.' },
                        { step: 'Stateful Transform', detail: 'Apply event-time watermarks, session windows, and stream-static dimension joins.' },
                        { step: 'Checkpointed Sink', detail: 'Write atomically to Delta tables with RocksDB checkpoints for instant restart recovery.' }
                    ],
                    snippetTitle: 'autoloader_stream.py',
                    snippet: `(spark.readStream.format("cloudFiles")\n  .option("cloudFiles.format", "json")\n  .option("cloudFiles.schemaLocation", "/mnt/schemas/events")\n  .load("/mnt/landing/events")\n  .writeStream.option("checkpointLocation", "/mnt/chk/events")\n  .trigger(availableNow=True).toTable("bronze.events"))`
                },
                outcomes: [
                    { metric: '1', label: 'Unified PySpark codebase serving both real-time and backfill modes' },
                    { metric: '65%', label: 'Compute savings using Trigger.AvailableNow on spiky feeds' },
                    { metric: '0', label: 'Lost records across cluster restarts via checkpointed state' }
                ],
                caseStudy: {
                    title: 'Auto Loader Ingestion for 20M Daily Telemetry Files',
                    challenge: 'Directory listing in S3/ADLS took 45 minutes per run before Spark even started processing data.',
                    solution: 'Switched to Databricks Auto Loader with file-notification queues and rescue columns for malformed JSON.',
                    result: 'Cut ingestion startup from 45 minutes to 12 seconds with automatic malformed-record quarantine.'
                }
            },
            {
                slug: 'data-quality-observability',
                text: 'Data Quality & Observability',
                title: 'Automated Data Quality, Testing & Observability',
                description: 'Shift-left data quality gates using dbt tests, Great Expectations, and Lakeflow expectations that stop bad data before it hits BI or AI.',
                image: '/infographic-database.png',
                stack: ['dbt Tests', 'Great Expectations', 'Delta Expectations', 'Monte Carlo / OpenLineage', 'Quarantine Tables'],
                features: [
                    { title: 'Quarantine-Not-Crash Patterns', description: 'Invalid records route cleanly to a quarantine table with failure reasons while valid rows keep flowing.' },
                    { title: 'Freshness & Volume Monitors', description: 'Automated anomaly alerts detect silent upstream stalls, null spikes, and distribution drift.' },
                    { title: 'CI/CD Data Regression Gates', description: 'Pull requests run dbt slim-CI tests against sample slices before merging to production.' }
                ],
                architecture: {
                    summary: 'Three-tier quality gates (Schema -> Business Rules -> Statistical Freshness) across every Medallion hop.',
                    stages: [
                        { step: 'Contract Check', detail: 'Validate required columns, data types, and primary-key uniqueness at Bronze->Silver.' },
                        { step: 'Quarantine Routing', detail: 'Split failing records into dq_quarantine with rule_id and payload for fast triage.' },
                        { step: 'Observability Scorecard', detail: 'Publish daily table health scores and freshness SLAs to stakeholders.' }
                    ],
                    snippetTitle: 'dbt_quality_contract.yml',
                    snippet: `models:\n  - name: fct_invoices\n    columns:\n      - name: invoice_id\n        tests: [unique, not_null]\n      - name: amount_usd\n        tests: [dbt_utils.accepted_range: { min_value: 0 }]`
                },
                outcomes: [
                    { metric: '90%', label: 'Reduction in executive-reported dashboard data bugs' },
                    { metric: '< 5 min', label: 'Detection time for silent upstream feed delays' },
                    { metric: '100%', label: 'PR coverage via automated dbt Slim CI quality checks' }
                ],
                caseStudy: {
                    title: 'Eliminating Silent Pipeline Breakages for Executive Finance',
                    challenge: 'Null currency codes from an upstream SaaS API silently zeroed out $2M in weekly revenue dashboards.',
                    solution: 'Deployed dbt contract tests + quarantine routing + freshness monitors across all Gold finance tables.',
                    result: 'Caught 14 upstream vendor schema regressions automatically before they reached any dashboard.'
                }
            },
            {
                slug: 'lineage-catalog-privacy',
                text: 'Lineage, Catalog & Privacy',
                title: 'Data Catalog, Lineage & PII Privacy Engineering',
                description: 'Automated data discovery, end-to-end column lineage, and deterministic PII tokenization for HIPAA, GDPR, and CCPA compliance.',
                image: '/infographic-database.png',
                stack: ['Microsoft Purview', 'Unity Catalog', 'OpenLineage', 'PII Tokenization', 'Row/Column Security'],
                features: [
                    { title: 'Automated PII Classification', description: 'Scan and tag SSN, MRN, email, and financial identifiers automatically on ingestion.' },
                    { title: 'Impact Analysis Lineage', description: 'Preview every downstream table, dashboard, and AI agent affected before changing an upstream column.' },
                    { title: 'Right-to-be-Forgotten Ready', description: 'Tokenized identity vaults allow compliant GDPR/CCPA erasure without breaking analytical aggregates.' }
                ],
                architecture: {
                    summary: 'Central metadata catalog ingesting OpenLineage events and enforcing tag-driven privacy policies.',
                    stages: [
                        { step: 'Auto-Discovery', detail: 'Scheduled crawlers classify sensitive columns and attach business glossary terms.' },
                        { step: 'Tokenization Vault', detail: 'Replace raw PII with deterministic surrogate tokens in Silver/Gold; restrict raw vault access.' },
                        { step: 'Lineage Graph', detail: 'Emit OpenLineage metadata from Spark, dbt, and BI tools into a searchable impact graph.' }
                    ],
                    snippetTitle: 'pii_tag_policy.sql',
                    snippet: `ALTER TABLE silver.patients\n  ALTER COLUMN ssn SET TAGS ('sensitivity' = 'restricted_pii', 'mask_rule' = 'last4');`
                },
                outcomes: [
                    { metric: '100%', label: 'Sensitive PII columns classified and masked across non-prod & prod' },
                    { metric: '5 min', label: 'Impact analysis for upstream schema changes (down from days)' },
                    { metric: '0', label: 'Unmasked PII exposures in dev/test sandboxes' }
                ],
                caseStudy: {
                    title: 'Enterprise PII Privacy Vault for Cross-Border Analytics',
                    challenge: 'Data scientists needed production-realistic datasets in dev without exposing customer PII.',
                    solution: 'Built a deterministic tokenization pipeline and tag-driven column masking across Unity Catalog & Purview.',
                    result: 'Unlocked safe AI/ML experimentation across 40 engineers while passing GDPR/HIPAA reviews.'
                }
            },
            {
                slug: 'data-contracts-finops',
                text: 'Data Contracts & FinOps',
                title: 'Data Contracts, SLAs & Cloud Data FinOps',
                description: 'Producer-consumer data contracts paired with granular compute/storage cost attribution to eliminate surprise cloud bills.',
                image: '/infographic-database.png',
                stack: ['Data Contracts (YAML/JSON)', 'Databricks Billing Tables', 'Snowflake Resource Monitors', 'Azure Cost Management'],
                features: [
                    { title: 'Versioned Data Contracts', description: 'Formal schema, freshness, and ownership SLAs agreed between app teams and data consumers.' },
                    { title: 'Unit-Cost Attribution', description: 'Tag every pipeline, warehouse, and dashboard by department/product for transparent showback.' },
                    { title: 'Automated Waste Cleanup', description: 'Lifecycle policies vacuum old Delta versions, archive cold partitions, and halt idle clusters.' }
                ],
                architecture: {
                    summary: 'Contract-enforced ingestion combined with daily FinOps telemetry and automated cost guardrails.',
                    stages: [
                        { step: 'Contract Spec', detail: 'Git-versioned YAML defines schema, PII tags, owner, and freshness SLA per dataset.' },
                        { step: 'Cost Telemetry', detail: 'Ingest cloud billing + warehouse query history to compute cost-per-pipeline and cost-per-query.' },
                        { step: 'Guardrail Automation', detail: 'Resource monitors and budget alerts throttle runaway queries before spend spikes.' }
                    ],
                    snippetTitle: 'dataset_contract.yaml',
                    snippet: `dataset: gold.policy_risk_scores\nowner: actuarial-platform@enterprise.com\nfreshness_sla: "06:00 UTC daily"\nbreaking_change_notice_days: 14`
                },
                outcomes: [
                    { metric: '38%', label: 'Average cloud data platform spend reduction in first 60 days' },
                    { metric: '100%', label: 'Compute spend attributed to owning business unit & pipeline' },
                    { metric: '0', label: 'Surprise monthly billing overruns after budget guardrails' }
                ],
                caseStudy: {
                    title: 'Cloud Data FinOps Turnaround Across 3 Analytical Platforms',
                    challenge: 'Unmonitored ad-hoc queries and retained 90-day unvacuumed Delta snapshots bloated cloud spend by 2x.',
                    solution: 'Implemented cost-per-query attribution, automated Delta VACUUM schedules, and warehouse caps.',
                    result: 'Saved $145k annualized while keeping all Tier-1 SLAs green.'
                }
            },
            {
                slug: 'postgres-pgvector',
                text: 'PostgreSQL & pgvector',
                title: 'PostgreSQL, Supabase & pgvector AI Data Platforms',
                description: 'High-performance PostgreSQL engineering with Row-Level Security (RLS), JSONB indexing, and HNSW pgvector hybrid search.',
                image: '/infographic-database.png',
                stack: ['PostgreSQL 16', 'Supabase', 'pgvector (HNSW)', 'Row-Level Security', 'GIN / GiST Indexes'],
                features: [
                    { title: 'Database-Native Vector + Hybrid Search', description: 'Combine pgvector HNSW semantic similarity with PostgreSQL full-text ts_rank in one ACID query.' },
                    { title: 'Multi-Tenant RLS Isolation', description: 'Enforce tenant and role boundaries directly inside PostgreSQL policies — zero cross-tenant leaks.' },
                    { title: 'Query & Index Engineering', description: 'EXPLAIN ANALYZE tuning, partial/GIN JSONB indexes, and connection pooling (PgBouncer/Supavisor).' }
                ],
                architecture: {
                    summary: 'Operational + vector memory unified in PostgreSQL with strict schema isolation and RLS.',
                    stages: [
                        { step: '4-Primitives Schema', detail: 'Entities, Relationships, Events, and Policies with JSONB GIN indexes and append-only audit logs.' },
                        { step: 'Hybrid Retrieval', detail: 'Reciprocal Rank Fusion (RRF) merges pgvector cosine similarity with BM25/tsvector keyword match.' },
                        { step: 'RLS & Pooling', detail: 'JWT-bound RLS policies + transaction pooling sustain thousands of concurrent app sessions.' }
                    ],
                    snippetTitle: 'hybrid_pgvector_search.sql',
                    snippet: `SELECT id, name, 1 - (embedding <=> $1) AS semantic_score\nFROM saas.entities\nWHERE app_slug = $2 AND is_active = true\nORDER BY embedding <=> $1 LIMIT 10;`
                },
                outcomes: [
                    { metric: '< 45ms', label: 'p95 hybrid semantic + keyword retrieval via pgvector HNSW' },
                    { metric: '0', label: 'Separate vector DB sync bugs by co-locating vectors with operational data' },
                    { metric: '100%', label: 'Tenant isolation verified at the database RLS layer' }
                ],
                caseStudy: {
                    title: 'Unified Multi-Tenant AI & SaaS Platform on PostgreSQL + pgvector',
                    challenge: 'Maintaining a separate Pinecone index alongside Postgres caused stale permissions and sync drift.',
                    solution: 'Consolidated operational entities and HNSW embeddings into PostgreSQL with RLS-enforced hybrid search.',
                    result: 'Eliminated vector sync lag, cut infra cost by 40%, and achieved <50ms permission-aware retrieval.'
                }
            },
            {
                slug: 'sql-oracle-modernization',
                text: 'SQL Server & Oracle Modernization',
                title: 'SQL Server & Oracle Performance & Cloud Modernization',
                description: 'High-availability tuning, indexing, partitioning, and cloud migration (Azure SQL MI, PostgreSQL, or Lakehouse) for mission-critical RDBMS.',
                image: '/infographic-database.png',
                stack: ['SQL Server', 'Oracle', 'Azure SQL MI', 'T-SQL / PL-SQL', 'Query Store', 'Partitioning'],
                features: [
                    { title: 'Execution Plan & Index Tuning', description: 'Eliminate parameter sniffing, table scans, and deadlocks using Query Store and covering indexes.' },
                    { title: 'Zero-Downtime Cloud Migration', description: 'Online log-shipping and DMS cutovers from legacy on-prem servers to managed cloud databases.' },
                    { title: 'License & TCO Optimization', description: 'Right-size vCores or migrate Oracle/SQL Server workloads to PostgreSQL to slash licensing costs.' }
                ],
                architecture: {
                    summary: 'Telemetry-driven RDBMS tuning and phased cloud replatforming.',
                    stages: [
                        { step: 'Baseline & Wait Stats', detail: 'Capture CPU, IO, and lock wait statistics via Query Store / AWR reports.' },
                        { step: 'Surgical Optimization', detail: 'Fix top-10 offending queries, missing covering indexes, and skewed statistics.' },
                        { step: 'Managed Cloud Cutover', detail: 'Replicate continuously to Azure SQL / PostgreSQL and switch connection strings cleanly.' }
                    ],
                    snippetTitle: 'covering_index_fix.sql',
                    snippet: `CREATE NONCLUSTERED INDEX ix_orders_tenant_status\nON dbo.Orders (tenant_id, status, created_at DESC)\nINCLUDE (total_amount, customer_id);`
                },
                outcomes: [
                    { metric: '85%', label: 'Faster p95 transaction latency on core OLTP stored procedures' },
                    { metric: '60%', label: 'Annual database license savings after cloud right-sizing' },
                    { metric: '0', label: 'Unplanned downtime during production database cutovers' }
                ],
                caseStudy: {
                    title: 'Rescuing a Locking-Bound SQL Server ERP Database',
                    challenge: 'Deadlocks during peak billing hours froze order entry for 300+ internal users.',
                    solution: 'Enabled Read Committed Snapshot Isolation (RCSI), added covering indexes, and refactored 6 hot sprocs.',
                    result: 'Deadlocks dropped to zero and peak CPU utilization fell from 96% to 28%.'
                }
            },
            {
                slug: 'nosql-document-stores',
                text: 'NoSQL & Document Stores',
                title: 'NoSQL, Document & Key-Value Systems (MongoDB, Cosmos DB, Redis)',
                description: 'High-scale schema design, shard-key selection, and low-latency caching architectures for modern distributed applications.',
                image: '/infographic-database.png',
                stack: ['MongoDB', 'Azure Cosmos DB', 'DynamoDB', 'Redis', 'Change Streams'],
                features: [
                    { title: 'Access-Pattern Schema Design', description: 'Model embedding vs. referencing and high-cardinality partition keys to prevent hot shards.' },
                    { title: 'Global Multi-Region Low Latency', description: 'Configure Cosmos DB / DynamoDB global tables with tuned consistency levels and RU budgets.' },
                    { title: 'Redis Caching & Rate Limiting', description: 'Read-through/write-aside caching and semantic LLM response caching for sub-10ms reads.' }
                ],
                architecture: {
                    summary: 'Polyglot persistence pairing document stores with Redis caching and Change Stream sync to analytics.',
                    stages: [
                        { step: 'Partition Key Strategy', detail: 'Select composite tenant + entity keys ensuring even throughput distribution.' },
                        { step: 'Cache Layer', detail: 'Redis absorbs hot read traffic and session state with TTL-bounded invalidation.' },
                        { step: 'Analytical Sync', detail: 'Change Streams replicate document updates into the Lakehouse without impacting OLTP RUs.' }
                    ],
                    snippetTitle: 'cosmos_partition_doc.json',
                    snippet: `{\n  "id": "policy_88412",\n  "pk": "tenant_wtw#2026",\n  "docType": "assessment",\n  "ttl": 2592000\n}`
                },
                outcomes: [
                    { metric: '< 8ms', label: 'p99 global point-read latency on partitioned document stores' },
                    { metric: '50%', label: 'Lower Cosmos DB RU spend after fixing hot partition keys' },
                    { metric: '99.99%', label: 'Availability across active-active regional failovers' }
                ],
                caseStudy: {
                    title: 'Eliminating Hot Partitions on a Multi-Region Cosmos DB Platform',
                    challenge: 'Date-only partition keys caused 429 throttling errors every morning during global login peaks.',
                    solution: 'Redesigned synthetic composite partition keys and added Redis caching for static reference catalogs.',
                    result: 'Eliminated 429 throttling completely and cut monthly RU provisioning in half.'
                }
            },
            {
                slug: 'healthcare-data-engineering',
                text: 'Healthcare Data & FHIR',
                title: 'Healthcare Data Engineering (HL7, FHIR & HIPAA)',
                description: 'Ingesting, de-identifying, and normalizing clinical feeds (HL7 v2, FHIR R4, CCDA, X12 Claims) into a HIPAA-compliant Lakehouse.',
                image: '/infographic-database.png',
                stack: ['FHIR R4', 'HL7 v2', 'PySpark', 'Medallion Lakehouse', 'HIPAA Safe Harbor', 'Azure Health Data Services'],
                features: [
                    { title: 'HL7 / FHIR Ingestion', description: 'Real-time parsing of clinical encounters, labs, and claims into normalized Bronze/Silver schemas.' },
                    { title: 'Automated PHI De-identification', description: 'HIPAA Safe Harbor masking, date shifting, and deterministic patient tokenization at ingestion.' },
                    { title: 'Population Health & AI Gold Marts', description: 'Curated longitudinal patient views ready for HEDIS quality metrics and clinical AI models.' }
                ],
                architecture: {
                    summary: 'HIPAA-compliant Medallion clinical Lakehouse with automated PHI tokenization between Bronze and Silver.',
                    stages: [
                        { step: 'Clinical Ingest (Bronze)', detail: 'Receive HL7/FHIR bundles and X12 837/835 claims into encrypted, access-restricted Bronze storage.' },
                        { step: 'De-ID & Normalize (Silver)', detail: 'Strip 18 HIPAA identifiers via deterministic vault tokens and map to FHIR R4 / OMOP CDM.' },
                        { step: 'Clinical Analytics (Gold)', detail: 'Serve longitudinal care-gap, risk-adjustment, and operational dashboards.' }
                    ],
                    snippetTitle: 'fhir_bronze_to_silver.py',
                    snippet: `df_silver = (\n  spark.read.table("bronze.fhir_encounters")\n    .withColumn("patient_token", tokenize_phi(F.col("subject.reference")))\n    .drop("raw_patient_name", "raw_dob")\n)`
                },
                outcomes: [
                    { metric: '100%', label: 'Automated HIPAA Safe Harbor de-identification before analytics' },
                    { metric: '12x', label: 'Faster clinical cohort queries vs. legacy HL7 flat-file scripts' },
                    { metric: 'Zero', label: 'Unmasked PHI fields exposed to downstream BI or ML workspaces' }
                ],
                caseStudy: {
                    title: 'Unified FHIR & Claims Lakehouse for Population Health Analytics',
                    challenge: 'Disparate EHR feeds and monthly payer claims took 3 weeks to reconcile for care-gap outreach.',
                    solution: 'Built a PySpark Medallion pipeline normalizing HL7/FHIR + X12 claims with automated PHI tokenization.',
                    result: 'Cut care-gap reporting turnaround from 3 weeks to daily refresh with full HIPAA audit trails.'
                }
            },
            {
                slug: 'financial-insurance-data',
                text: 'Financial & Insurance Data',
                title: 'Financial, Actuarial & Insurance Data Platforms',
                description: 'Auditable, high-precision data pipelines for policy/claims analytics, actuarial risk modeling, regulatory reporting, and ledger reconciliation.',
                image: '/infographic-database.png',
                stack: ['Delta Lake / Snowflake', 'dbt', 'Python / PySpark', 'SCD Type 2', 'SOX / Audit Controls'],
                features: [
                    { title: 'Point-in-Time Actuarial Snapshots', description: 'Immutable as-of date snapshots ensure loss-triangle and reserve calculations are 100% reproducible.' },
                    { title: 'Automated Ledger & Claims Parity', description: 'Penny-exact debit/credit and policy-to-GL reconciliation gates before publishing regulatory extracts.' },
                    { title: 'AI-Ready Underwriting Features', description: 'Governed feature tables feeding pricing, risk-scoring, and broker copilot workflows.' }
                ],
                architecture: {
                    summary: 'Bitemporal (valid_time + transaction_time) Lakehouse architecture designed for financial and actuarial auditability.',
                    stages: [
                        { step: 'Immutable Event Ledger', detail: 'Capture every policy endorsement, claim reserve update, and GL posting as append-only events.' },
                        { step: 'Bitemporal Silver', detail: 'Maintain both effective business dates and system-recorded timestamps for exact restatements.' },
                        { step: 'Actuarial & Finance Gold', detail: 'Publish reconciled loss triangles, bordereaux, and executive P&L marts with full lineage.' }
                    ],
                    snippetTitle: 'as_of_loss_triangle.sql',
                    snippet: `SELECT accident_year, development_month, SUM(incurred_loss_usd) AS incurred\nFROM gold.claims_bitemporal\nWHERE recorded_at <= TIMESTAMP '2026-09-30 23:59:59'\nGROUP BY 1, 2 ORDER BY 1, 2;`
                },
                outcomes: [
                    { metric: '100%', label: 'Reproducible point-in-time actuarial and financial restatements' },
                    { metric: '70%', label: 'Faster quarterly regulatory & bordereaux data preparation' },
                    { metric: '$0.00', label: 'Tolerance on automated policy-to-ledger reconciliation gates' }
                ],
                caseStudy: {
                    title: 'Bitemporal Policy & Claims Analytics Modernization',
                    challenge: 'Overwritten operational tables made it impossible to reproduce prior-quarter actuarial loss triangles.',
                    solution: 'Implemented append-only event capture and bitemporal Delta tables with automated GL parity tests.',
                    result: 'Delivered 100% auditable point-in-time reporting and cut actuarial data prep from 10 days to 2 hours.'
                }
            }
        ]
    },
    {
        id: 'ai-engineering',
        slug: 'ai-engineering',
        icon: Cpu,
        title: 'AI Engineering',
        description: 'Agentic Systems (LangGraph/MCP), Hybrid RAG, LLM Ops & Evaluation, AI Governance, and Applied ML',
        infographic: '/infographic-ai.png',
        capabilities: [
            ...AI_ENGINEERING_SUBCAPS,
            {
                slug: 'custom-ai-models',
                text: 'Custom AI model development',
                title: 'Custom AI Model Development',
                description: 'Building bespoke machine learning models tailored to your specific business problems.',
                image: '/infographic-ai.png',
                features: [
                    { title: 'Predictive Analytics', description: 'Forecasting trends and behaviors with high accuracy.' },
                    { title: 'Computer Vision', description: 'Image and video analysis for automation and quality control.' },
                    { title: 'NLP Solutions', description: 'Natural language processing for sentiment analysis and text classification.' }
                ]
            },
            {
                slug: 'llm-integration',
                text: 'LLM integration & fine-tuning',
                title: 'LLM Integration & Fine-Tuning',
                description: 'Leveraging Large Language Models (GPT, Claude, Llama) for enterprise applications.',
                image: '/infographic-ai.png',
                features: [
                    { title: 'RAG Architecture', description: 'Retrieval-Augmented Generation for grounded, accurate AI responses.' },
                    { title: 'Private Hosting', description: 'Deploying open-source models within your secure infrastructure.' },
                    { title: 'Fine-Tuning', description: 'Adapting foundation models to your domain-specific data and voice.' }
                ]
            },
            {
                slug: 'ml-pipelines',
                text: 'ML pipeline development',
                title: 'ML Pipeline MLOps',
                description: 'End-to-end automation for model training, deployment, and monitoring.',
                image: '/infographic-ai.png',
                features: [
                    { title: 'Automated Training', description: 'CI/CD for machine learning models ensuring reproducibility.' },
                    { title: 'Model Monitoring', description: 'Tracking drift and performance metrics in real-time production.' },
                    { title: 'Feature Stores', description: 'Centralized management of model features for consistency.' }
                ]
            },
            {
                slug: 'ai-strategy',
                text: 'AI strategy consulting',
                title: 'AI Strategy Consulting',
                description: 'Guiding your organization through the AI transformation journey.',
                image: '/infographic-ai.png',
                features: [
                    { title: 'Use Case Discovery', description: 'Identifying high-impact opportunities for AI implementation.' },
                    { title: 'Feasibility Analysis', description: 'Technical and economic assessment of proposed AI projects.' },
                    { title: 'Roadmap Planning', description: 'Phased implementation plans aligned with business goals.' }
                ]
            }
        ]
    },
    {
        id: 'custom-applications',
        slug: 'custom-applications',
        icon: Code,
        title: 'Custom Applications',
        description: 'Full-stack web and enterprise application development',
        infographic: '/infographic-custom-apps.png',
        capabilities: [
            // Core Competencies
            {
                slug: 'modern-web-applications',
                text: 'Modern Web Applications',
                title: 'Modern Web Application Development',
                description: 'Responsive, single-page applications (SPAs) built with React, Angular, or Vue.',
                image: '/infographic-custom-apps.png',
                features: [
                    { title: 'Responsive Design', description: 'Mobile-first interfaces that look great on any device.' },
                    { title: 'Performance Optimization', description: 'Optimized loading times and smooth interactions using modern build tools like Vite and Next.js.' },
                    { title: 'Scalable Architecture', description: 'Designed to grow with your user base and feature set from day one.' }
                ]
            },
            {
                slug: 'microservices-architecture',
                text: 'Microservices Architecture',
                title: 'Microservices & Distributed Systems',
                description: 'Decouple your monolithic applications into independently deployable, scalable services.',
                image: '/infographic-custom-apps.png',
                features: [
                    { title: 'Independent Scaling', description: 'Scale individual components based on demand rather than the entire application.' },
                    { title: 'System Resilience', description: 'Isolate failures to prevent system-wide outages; services fail gracefully.' },
                    { title: 'Development Agility', description: 'Enable smaller, autonomous teams to develop, deploy, and scale their services independently.' }
                ]
            },
            {
                slug: 'api-development',
                text: 'API Development',
                title: 'REST & GraphQL API Development',
                description: 'Robust, secure, and documented APIs to power your integrations and front-end applications.',
                image: '/infographic-custom-apps.png',
                features: [
                    { title: 'API-First Design', description: 'Defining contracts with OpenAPI (Swagger) before writing code ensures consistency.' },
                    { title: 'Enterprise Security', description: 'Implementing OAuth2, JWT, and rate limiting to protect your sensitive data.' },
                    { title: 'High Performance', description: 'Caching, compression, and efficient database queries for high-throughput endpoints.' }
                ]
            },
            {
                slug: 'legacy-modernization',
                text: 'Legacy Modernization',
                title: 'Legacy System Modernization',
                description: 'Transform outdated systems into modern, cloud-native applications without disrupting business operations.',
                image: '/infographic-custom-apps.png',
                features: [
                    { title: 'Strangler Fig Pattern', description: 'Incrementally replacing legacy functionality with new applications and services.' },
                    { title: 'Cloud Migration', description: 'Moving on-premise workloads to scalable cloud infrastructure (AWS/Azure).' },
                    { title: 'Code Refactoring', description: 'Improving code quality and maintainability while preserving critical business logic.' }
                ]
            },

            // Specific Technologies
            {
                slug: 'blazor',
                text: 'Blazor Development',
                title: 'Blazor Web Development',
                description: 'Build interactive, high-performance web UIs using C# instead of JavaScript.',
                image: '/infographic-custom-apps.png',
                features: [
                    { title: 'Full-Stack C#', description: 'Share code and logic between client and server for a unified development experience.' },
                    { title: 'WebAssembly Support', description: 'Run client-side code at near-native speed directly in the browser.' },
                    { title: 'Component Ecosystem', description: 'Leverage a rich ecosystem of reusable UI components for rapid development.' }
                ]
            },
            {
                slug: 'maui',
                text: '.NET MAUI',
                title: '.NET MAUI Cross-Platform',
                description: 'Build native apps for Android, iOS, macOS, and Windows from a single shared codebase.',
                image: '/infographic-custom-apps.png',
                features: [
                    { title: 'Single Codebase', description: 'Write once, run everywhere while maintaining native performance and look-and-feel.' },
                    { title: 'Native UI', description: 'Access native platform APIs and UI controls directly from C#.' },
                    { title: 'Enterprise Ready', description: 'Trusted by enterprises for building scalable, maintainable cross-platform solutions.' }
                ]
            },
            {
                slug: 'android',
                text: 'Android Development',
                title: 'Native Android Development',
                description: 'Create powerful, feature-rich native Android applications using Kotlin and Jetpack Compose.',
                image: '/infographic-mobile.png',
                features: [
                    { title: 'Kotlin First', description: 'Utilization of modern Kotlin features for safer, more concise code.' },
                    { title: 'Jetpack Compose', description: 'Building modern, reactive UIs with Google\'s latest toolkit.' },
                    { title: 'Performance Optimization', description: 'Deep profiling and optimization for battery life and responsiveness.' }
                ]
            },
            {
                slug: 'ios',
                text: 'iOS Development',
                title: 'Native iOS Development',
                description: 'Deliver premium native iOS experiences using Swift and SwiftUI.',
                image: '/infographic-mobile.png',
                features: [
                    { title: 'Swift & SwiftUI', description: 'Modern, declarative UI development for the Apple ecosystem.' },
                    { title: 'Human Interface Guidelines', description: 'Strict adherence to Apple\'s design principles for top-tier user experience.' },
                    { title: 'App Store Success', description: 'End-to-end support for App Store submission and compliance.' }
                ]
            }
        ]
    },
    {
        id: 'cloud-solutions',
        slug: 'cloud-solutions',
        icon: Cloud,
        title: 'Cloud Solutions',
        description: 'AWS, Azure, and Google Cloud Platform expertise',
        infographic: '/infographic-cloud.png',
        capabilities: [
            {
                slug: 'finops-optimization',
                text: 'FinOps & Cost Optimization',
                title: 'FinOps & Cloud Cost Optimization',
                description: 'Maximize business value by enabling engineering and finance teams to collaborate on cloud spending decisions.',
                image: '/infographic-cloud.png',
                features: [
                    { title: 'Visibility & Allocation', description: 'Real-time dashboards breaking down spend by business unit, application, and team.' },
                    { title: 'Rate Optimization', description: 'Strategic management of Reserved Instances, Savings Plans, and Spot potential.' },
                    { title: 'Cloud Governance', description: 'Automated policies to prevent waste and ensure budget accountability.' }
                ]
            },
            'Cloud migration',
            'Infrastructure as Code',
            'Serverless architecture',
            'Multi-cloud strategy'
        ]
    },
    {
        id: 'microsoft-platform',
        slug: 'microsoft-platform',
        icon: Target,
        title: 'Microsoft Platform',
        description: 'SharePoint, Power Platform, and Dynamics 365 ecosystem',
        infographic: '/infographic-microsoft.png',
        capabilities: [
            {
                slug: 'spfx',
                text: 'SharePoint Framework (SPFx)',
                title: 'SharePoint Framework (SPFx) Development',
                description: 'Build modern, responsive, and mobile-ready intranets with custom client-side web parts and extensions.',
                image: '/infographic-microsoft.png',
                features: [
                    { title: 'Custom Web Parts', description: 'Develop rich, responsive client-side web parts using React, Angular, or Vue that integrate seamlessly with SharePoint Modern Experience.' },
                    { title: 'Viva Connections', description: 'Extend your intranet into Microsoft Teams with Viva Connections cards and adaptive dashboard components.' },
                    { title: 'Application Customizers', description: 'Inject scripts and styling across modern site collections to deliver consistent branding and global navigation.' }
                ]
            },
            {
                slug: 'microsoft-teams',
                text: 'Microsoft Teams Development',
                title: 'Microsoft Teams App Development',
                description: 'Extend Microsoft Teams with custom tabs, bots, and messaging extensions to supercharge collaboration.',
                image: '/infographic-microsoft.png',
                features: [
                    { title: 'Collaborative Apps', description: 'Build context-aware tabs and personal apps that allow users to work together on content without leaving Teams.' },
                    { title: 'Conversational Bots', description: 'Deploy intelligent bots using the Bot Framework SDK to automate Q&A, workflows, and task management.' },
                    { title: 'Meeting Extensions', description: 'Create interactive experiences within the meeting lifecycle—pre-meeting, in-meeting side panels, and post-meeting summaries.' }
                ]
            },
            {
                slug: 'microsoft-graph-api',
                text: 'Microsoft Graph API',
                title: 'Microsoft Graph API Integration',
                description: 'Unlock the data in Microsoft 365. Connect users, mail, calendar, and documents into your custom apps.',
                image: '/infographic-microsoft.png',
                features: [
                    { title: 'Unified Data Access', description: 'Access a wealth of data across M365 (Exchange, OneDrive, SharePoint, Entra ID) through a single REST API endpoint.' },
                    { title: 'Real-time Webhooks', description: 'Subscribe to change notifications to trigger business logic instantly when emails arrive, files change, or events are updated.' },
                    { title: 'Security & Governance', description: 'Implement secure OAuth2.0 flows and granular permission scopes to ensure data is accessed safely and compliantly.' }
                ]
            },
            {
                slug: 'power-automate',
                text: 'Power Automate workflows',
                title: 'Power Automate Workflow Automation',
                description: 'Streamline repetitive tasks and paperless processes with advanced automated workflows.',
                image: '/infographic-microsoft.png',
                features: [
                    { title: 'Business Process Flows', description: 'Guide users through standard business processes with visual indicators and stage-gating logic.' },
                    { title: 'Advanced Connectors', description: 'Integrate with over 400+ services or build Custom Connectors to talk to your proprietary internal APIs.' },
                    { title: 'RPA & Desktop Flows', description: 'Automate legacy applications without APIs using UI flows and robotic process automation capabilities.' }
                ]
            },
            {
                slug: 'dynamics-365',
                text: 'Dynamics 365 suite',
                title: 'Dynamics 365 Solutions',
                description: 'Intelligent business applications that adapt to your changing needs across Sales, Service, and Operations.',
                image: '/infographic-microsoft.png',
                features: [
                    { title: 'Customer Engagement', description: 'Customize Dynamics 365 Sales and Customer Service modules to match your unique sales cycle.' },
                    { title: 'Plugin Development', description: 'Extend the platform core logic with server-side C# plugins to handle complex transaction validation.' },
                    { title: 'Power Platform Integration', description: 'Seamlessly extend D365 data with embedded Power Apps and Power BI dashboards.' }
                ]
            },
            {
                slug: 'power-platform',
                text: 'Power Apps & Power BI',
                title: 'Power Apps & Power BI Analytics',
                description: 'Empower your team with low-code apps and actionable insights through interactive data visualizations.',
                image: '/infographic-microsoft.png',
                features: [
                    { title: 'Canvas & Model-Driven Apps', description: 'Rapidly build interface-rich apps for mobile workforce or complex data-dense administration portals.' },
                    { title: 'Interactive Dashboards', description: 'Transform raw data into stunning visualizations and drill-down reports with Power BI.' },
                    { title: 'Dataverse Architecture', description: 'Leverage the secure, scalable Common Data Service (Dataverse) to model your business entities and relationships.' }
                ]
            }
        ]
    },
    {
        id: 'devops-infrastructure',
        slug: 'devops-infrastructure',
        icon: Code,
        title: 'DevOps & Infrastructure',
        description: 'Automated infrastructure provisioning and configuration management',
        infographic: '/infographic-devops.png',
        capabilities: [
            {
                slug: 'terraform',
                text: 'Terraform for IaC',
                title: 'Terraform Infrastructure as Code',
                description: 'We use Terraform to define cloud and on-premise resources in human-readable configuration files that you can version, reuse, and share.',
                image: '/infographic-devops.png',
                features: [
                    { title: 'Multi-Cloud Provisioning', description: 'Deploy infrastructure to AWS, Azure, Google Cloud, and Kubernetes from a single workflow.' },
                    { title: 'State Management', description: 'Track resource changes throughout your deployment lifecycle with robust state handling.' },
                    { title: 'Module Reusability', description: 'Create reusable components for standard infrastructure patterns to speed up development.' }
                ]
            },
            {
                slug: 'ansible',
                text: 'Ansible automation',
                title: 'Ansible Automation',
                description: 'Ansible is our tool of choice for configuration management, application deployment, and task automation. It is agentless and powerful.',
                image: '/infographic-devops.png',
                features: [
                    { title: 'Agentless Architecture', description: 'No software needed on remote nodes; uses standard SSH/WinRM.' },
                    { title: 'Playbook Automation', description: 'Define automation tasks in simple YAML, making it easy to read and version control.' },
                    { title: 'Configuration Drift', description: 'Ensure all servers remain in the desired state automatically.' }
                ]
            },
            {
                slug: 'terraform-cicd-automation',
                text: 'Terraform + CI/CD automation',
                title: 'Terraform & CI/CD Automation',
                description: 'End-to-end automation of infrastructure provisioning coupled with continuous integration and delivery.',
                image: '/infographic-devops.png',
                features: [
                    { title: 'GitOps Workflow', description: 'Infrastructure changes trigger automatic plan and apply in pipelines.' },
                    { title: 'Policy as Code', description: 'Automated compliance checks (Sentinel/OPA) before deployment.' },
                    { title: 'Drift Detection', description: 'Scheduled pipelines to detect and remediate manual changes.' }
                ]
            },
            {
                slug: 'kubernetes',
                text: 'Kubernetes orchestration',
                title: 'Kubernetes (K8s) Orchestration',
                description: 'We design and manage production-grade Kubernetes clusters for containerized application scaling and management.',
                image: '/infographic-devops.png',
                features: [
                    { title: 'Auto-Scaling', description: 'Automatically adjust the number of running pods based on CPU or memory usage.' },
                    { title: 'Self-Healing', description: 'Restart containers that fail, replace and reschedule containers when nodes die.' },
                    { title: 'Service Discovery', description: 'Automatically load balance traffic across your application containers.' }
                ]
            }
        ]
    },
    {
        id: 'mobile-development',
        slug: 'mobile-development',
        icon: Smartphone,
        title: 'Mobile Development',
        description: 'Native iOS, Android, and cross-platform solutions',
        infographic: '/infographic-mobile.png',
        capabilities: [
            {
                slug: 'ios-development',
                text: 'iOS (Swift) development',
                title: 'Native iOS Development',
                description: 'Building premium, high-performance applications for the Apple ecosystem.',
                image: '/infographic-mobile.png',
                features: [
                    { title: 'Swift & SwiftUI', description: 'Modern, declarative UI development for rapid iteration.' },
                    { title: 'App Store Success', description: 'End-to-end management of the submission and review process.' },
                    { title: 'Apple Hardware', description: 'Integration with camera, lidar, and biometric sensors.' }
                ]
            },
            {
                slug: 'android-development',
                text: 'Android (Kotlin) development',
                title: 'Native Android Development',
                description: 'Creating robust, scalable applications for the diverse Android device landscape.',
                image: '/infographic-mobile.png',
                features: [
                    { title: 'Modern Kotlin', description: 'Leveraging coroutines and Flow for asynchronous operations.' },
                    { title: 'Jetpack Compose', description: 'Building beautiful, reactive UIs with Google\'s latest toolkit.' },
                    { title: 'Material Design', description: 'Adherence to latest design guidelines for intuitive UX.' }
                ]
            },
            {
                slug: 'cross-platform-mobile',
                text: 'React Native & Flutter',
                title: 'Cross-Platform Mobile Development',
                description: 'One codebase, two native apps. Efficiency without compromising quality.',
                image: '/infographic-mobile.png',
                features: [
                    { title: 'Code Reusability', description: 'Share up to 90% of code between iOS and Android platforms.' },
                    { title: 'Near-Native Speed', description: 'High-performance rendering engines for smooth 60fps animations.' },
                    { title: 'Faster Time-to-Market', description: 'Launch on both platforms simultaneously with a smaller team.' }
                ]
            },
            {
                slug: 'mobile-cicd',
                text: 'Mobile CI/CD',
                title: 'Mobile DevOps & CI/CD',
                description: 'Automated building, testing, and deployment pipelines for mobile apps.',
                image: '/infographic-mobile.png',
                features: [
                    { title: 'Automated Testing', description: 'Running unit and UI tests on real devices before every release.' },
                    { title: 'OTA Updates', description: 'Pushing critical patches instantly using CodePush or similar tools.' },
                    { title: 'Release Management', description: 'Streamlined beta distribution via TestFlight and Play Console.' }
                ]
            }
        ]
    },
    {
        id: 'enterprise-integration',
        slug: 'enterprise-integration',
        icon: Target,
        title: 'Enterprise Integration',
        description: 'Connect and automate across enterprise platforms',
        infographic: '/infographic-integration.png',
        capabilities: [
            {
                slug: 'salesforce-sap-integration',
                text: 'Salesforce & SAP integration',
                title: 'Salesforce & SAP Integration',
                description: 'Unifying your CRM and ERP systems for a 360-degree view of your business.',
                image: '/infographic-integration.png',
                features: [
                    { title: 'Data Synchronization', description: 'Real-time syncing of customer and order data between platforms.' },
                    { title: 'Process Automation', description: 'Triggering fulfillment in SAP automatically when deals close in Salesforce.' },
                    { title: 'Custom Connectors', description: 'Building bespoke adapters for complex business logic preservation.' }
                ]
            },
            {
                slug: 'oracle-servicenow-integration',
                text: 'Oracle & ServiceNow',
                title: 'Oracle & ServiceNow Integration',
                description: 'Streamlining IT service management and enterprise resource planning.',
                image: '/infographic-integration.png',
                features: [
                    { title: 'ITSM Automation', description: 'Automating ticket creation based on Oracle system alerts.' },
                    { title: 'Asset Management', description: 'Keeping hardware and software inventory in sync across the enterprise.' },
                    { title: 'Workflow Orchestration', description: 'Cross-platform approvals and process chaining.' }
                ]
            },
            {
                slug: 'monitoring-observability',
                text: 'Datadog & Wiz monitoring',
                title: 'Datadog & Wiz Monitoring',
                description: 'Full-stack observability and cloud security posture management.',
                image: '/infographic-integration.png',
                features: [
                    { title: 'APM Implementation', description: 'Tracing requests across microservices to pinpoint latency.' },
                    { title: 'Security Scanning', description: 'Continuous vulnerability assessment of cloud infrastructure.' },
                    { title: 'Log Aggregation', description: 'Centralized logging for rapid incident response and auditing.' }
                ]
            },
            {
                slug: 'wms-supply-chain',
                text: 'Korber HighJump WMS',
                title: 'Korber HighJump WMS Integration',
                description: 'Optimizing supply chain operations through seamless warehouse management integration.',
                image: '/infographic-integration.png',
                features: [
                    { title: 'Inventory Visibility', description: 'Real-time stock levels exposed to e-commerce and ERP systems.' },
                    { title: 'Shipping Automation', description: 'Automated label generation and carrier selection.' },
                    { title: 'EDI Compliance', description: 'Standardized electronic data interchange with trading partners.' }
                ]
            },
            {
                slug: 'api-management',
                text: 'REST & GraphQL APIs',
                title: 'Enterprise API Management',
                description: 'Design, security, and lifecycle management for your API ecosystem.',
                image: '/infographic-integration.png',
                features: [
                    { title: 'Gateway Configuration', description: 'Centralized rate limiting, authentication, and routing.' },
                    { title: 'Developer Portals', description: 'Self-service documentation and key management for consumers.' },
                    { title: 'Version Control', description: 'Strategies for evolving APIs without breaking clients.' }
                ]
            },
            {
                slug: 'esb-middleware',
                text: 'Enterprise service bus',
                title: 'ESB & Middleware Solutions',
                description: 'Decoupled communication backbones for complex enterprise architectures.',
                image: '/infographic-integration.png',
                features: [
                    { title: 'Message Queuing', description: 'Reliable asynchronous processing with RabbitMQ or Azure Service Bus.' },
                    { title: 'Protocol Transformation', description: 'Bridging modern REST services with legacy SOAP/XML systems.' },
                    { title: 'Event Sourcing', description: 'Building reactive systems based on immutable event logs.' }
                ]
            }
        ]
    },
    {
        id: 'solutions-architecture',
        slug: 'solutions-architecture',
        icon: Target,
        title: 'Solutions Architecture',
        description: 'Enterprise architecture frameworks and strategic guidance',
        infographic: '/infographic-solutions.png',
        capabilities: [
            {
                slug: 'togaf-architecture',
                text: 'TOGAF architecture',
                title: 'TOGAF Enterprise Architecture',
                description: 'Implementing the Open Group Architecture Framework for standardized enterprise design.',
                image: '/infographic-solutions.png',
                features: [
                    { title: 'ADM Cycle', description: 'Iterative Architecture Development Method for continuous improvement.' },
                    { title: 'Stakeholder Management', description: 'Aligning business goals with technical constraints across the organization.' },
                    { title: 'Governance Models', description: 'Establishing clear decision-making frameworks for IT investments.' }
                ]
            },
            {
                slug: 'zachman-framework',
                text: 'Zachman Framework',
                title: 'Zachman Framework Implementation',
                description: 'Organizing architectural artifacts using the Zachman ontology for complete enterprise visibility.',
                image: '/infographic-solutions.png',
                features: [
                    { title: 'Primitive Interrogatives', description: 'Mapping Who, What, Where, When, Why, and How across architecture layers.' },
                    { title: 'Gap Analysis', description: 'Identifying missing components or redundancies in your current IT landscape.' },
                    { title: 'Taxonomy Standardization', description: 'Creating a common vocabulary for business and IT alignment.' }
                ]
            },
            {
                slug: 'aws-well-architected',
                text: 'AWS Well-Architected',
                title: 'AWS Well-Architected Framework',
                description: 'Designing and reviewing cloud workloads against the six pillars of operational excellence.',
                image: '/infographic-solutions.png',
                features: [
                    { title: 'Operational Excellence', description: 'Running and monitoring systems to deliver business value.' },
                    { title: 'Security & Reliability', description: 'Protecting information and ensuring workload recovery.' },
                    { title: 'Cost Optimization', description: 'Avoid unnecessary costs while meeting performance requirements.' }
                ]
            },
            {
                slug: 'safe-agile',
                text: 'SAFe Agile methodology',
                title: 'SAFe Agile Methodology',
                description: 'Scaling Agile practices to the enterprise level for coordinated delivery.',
                image: '/infographic-solutions.png',
                features: [
                    { title: 'Program Increment Planning', description: 'Aligning teams to a shared mission and vision.' },
                    { title: 'Lean Portfolio Management', description: 'Connecting strategy to execution through value streams.' },
                    { title: 'Continuous Delivery', description: 'Building a pipeline for on-demand releases.' }
                ]
            },
            {
                slug: 'enterprise-governance',
                text: 'Enterprise governance',
                title: 'Enterprise Governance Strategy',
                description: 'Policies and frameworks to ensure IT delivers value while mitigating risk.',
                image: '/infographic-solutions.png',
                features: [
                    { title: 'Standardization', description: 'Defining approved technology stacks and patterns.' },
                    { title: 'Compliance Audits', description: 'Regular reviews against regulatory and internal standards.' },
                    { title: 'Risk Management', description: 'Proactive identification and mitigation of improved risks.' }
                ]
            },
            {
                slug: 'architecture-consulting',
                text: 'Architecture consulting',
                title: 'Strategic Architecture Consulting',
                description: 'Expert guidance for complex digital transformation initiatives.',
                image: '/infographic-solutions.png',
                features: [
                    { title: 'Current State Assessment', description: 'Deep analysis of existing legacy systems and technical debt.' },
                    { title: 'Target Architecture', description: 'Designing the future state ecosystem aligned with 3-5 year goals.' },
                    { title: 'Vendor Selection', description: 'Unbiased evaluation of third-party platforms and tools.' }
                ]
            }
        ]
    },
    ...ENGINEERING_PILLAR_ENTRIES
];

function dedupeSubCaps(lists) {
    const seen = new Set();
    const out = [];
    for (const list of lists) {
        for (const item of list || []) {
            const key = typeof item === 'object' ? item.slug || item.text : item;
            if (!key || seen.has(key)) continue;
            seen.add(key);
            out.push(item);
        }
    }
    return out;
}

const legacyCustomApps = baseTechnicalCapabilities.find((c) => c.slug === 'custom-applications')?.capabilities || [];
const legacyMobileDev = baseTechnicalCapabilities.find((c) => c.slug === 'mobile-development')?.capabilities || [];

const appDevelopmentEntry = {
    id: 'app-development',
    slug: 'app-development',
    icon: Code,
    title: 'App Development',
    badge: 'Includes Mobile',
    description: 'Full-stack web applications, scalable cloud APIs, and native & cross-platform mobile development (iOS, Android, React Native, Flutter, .NET MAUI)',
    infographic: '/infographic-custom-apps.png',
    bootcampTrack: {
        name: 'App Development (Web & Mobile)',
        credentials: 'Full-Stack Web, Cloud APIs & Mobile Engineering',
        url: 'https://seattle-technical.com',
    },
    capabilities: dedupeSubCaps([FULL_STACK_SUBCAPS, legacyCustomApps, legacyMobileDev]),
};

export const technicalCapabilities = [
    ...baseTechnicalCapabilities,
    appDevelopmentEntry,
];

const PRIMARY_BOOTCAMP_SLUGS = [
    'platforms-engineering',
    'data-engineering',
    'app-development',
    'cybersecurity',
];

export const primaryBootcampCapabilities = PRIMARY_BOOTCAMP_SLUGS
    .map((slug) => technicalCapabilities.find((cap) => cap.slug === slug))
    .filter(Boolean);

export const deliveryModels = [
    {
        icon: Zap,
        title: 'Pre-Built AI Agents',
        description: 'Deploy ready-made AI solutions in days with proven ROI',
        benefits: ['Fastest time to value', 'Predictable pricing', 'Proven results']
    },
    {
        icon: Code,
        title: 'Custom Development',
        description: 'Tailored solutions built to your exact specifications',
        benefits: ['Complete flexibility', 'Expert team', 'Scalable architecture']
    },
    {
        icon: Shield,
        title: 'Consulting & Advisory',
        description: 'Strategic guidance for your technology initiatives',
        benefits: ['Technology strategy', 'Architecture review', 'Best practices']
    }
];
