import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import * as THREE from 'three';
import GLOBE from 'vanta/dist/vanta.globe.min.js';
import { ArrowRight, Code, Cloud, Database, CheckCircle, Brain, Shield, Bot, ShoppingCart, Landmark, Megaphone, Cpu, Heart, TrendingUp, Building2, Server, Scale, Store, HandHeart, Home } from 'lucide-react';
import { Button } from '@/shared/ui/button';
import { useTheme } from 'next-themes';
import { useContent } from '@/context/ContentContext';
import SEO from '@/components/common/SEO';
import {
  AutoFitSection,
  MobileKpiRing,
  MobileSnapCarousel,
  MobileVisualTile,
  ResponsiveCopy,
} from 'synolic.core/blueprints';
import { listIndustries } from '@/portal/lib/portalEntities';

const HomePage = () => {
  const vantaRef = useRef(null);
  const { theme } = useTheme();
  const contentContext = useContent();

  console.log('HomePage Render - ContentContext:', contentContext);
  const content = contentContext?.content || {}; // Fallback if context is missing
  const [industries, setIndustries] = useState([]);

  useEffect(() => {
    document.documentElement.classList.add('portal-snap-scroll');
    return () => {
      document.documentElement.classList.remove('portal-snap-scroll');
    };
  }, []);

  useEffect(() => {
    let active = true;
    listIndustries()
      .then((rows) => {
        if (active && Array.isArray(rows)) setIndustries(rows);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const industryIconMap = {
    ShoppingCart,
    Landmark,
    Megaphone,
    Cpu,
    Heart,
    TrendingUp,
    Building2,
    Shield,
    Server,
    Scale,
    Store,
    HandHeart,
    Home,
  };

  // We need to store the effect instance in a ref to persist across renders 
  // but we also want to mark when it's active so we don't double-init
  const vantaEffect = useRef(null);

  useEffect(() => {
    if (!vantaRef.current) return;

    // cleanup previous effect if it exists (e.g. strict mode double-mount)
    if (vantaEffect.current) {
      vantaEffect.current.destroy();
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return undefined;

    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    if (isMobile || vantaRef.current.offsetWidth === 0) return undefined;

    try {
      vantaEffect.current = GLOBE({
        el: vantaRef.current,
        THREE: THREE, // Pass THREE directly to Vanta
        mouseControls: !isMobile,
        touchControls: true,
        gyroControls: false,
        minHeight: 200.00,
        minWidth: 200.00,
        scale: 1.00,
        scaleMobile: 0.75,
        color: 0x5b21b6,
        color2: 0x7e22ce,
        size: isMobile ? 0.75 : 1.1,
        backgroundColor: theme === 'dark' ? 0x0b0514 : 0xffffff,
        points: isMobile ? 8.00 : 12.00,
        maxDistance: isMobile ? 16.00 : 20.00,
        spacing: isMobile ? 18.00 : 16.00
      });
    } catch (error) {
      console.error('[VANTA] Initialization error:', error);
    }

    return () => {
      if (vantaEffect.current) {
        vantaEffect.current.destroy();
      }
    };
  }, [theme]); // Re-run when theme changes to update background color

  const corePillars = [
    {
      icon: Cloud,
      title: 'Platforms Engineering',
      mobileTitle: 'Platforms',
      href: '/capabilities/platforms-engineering',
      badge: 'AZ-104 · Network+',
      mobileBadge: 'Cloud & K8s',
      infographic: '/infographic-cloud.png',
      description: 'Azure & AWS Enterprise Landing Zones, production Kubernetes (AKS/EKS), Terraform/Bicep IaC, OpenTelemetry observability, and Cloud FinOps.',
      mobileDescription: 'Cloud landing zones, Kubernetes, IaC & FinOps.'
    },
    {
      icon: Database,
      title: 'Data Engineering',
      mobileTitle: 'Data',
      href: '/capabilities/data-engineering',
      badge: 'DP-700 · AI-300 · Data+',
      mobileBadge: 'Lakehouse',
      infographic: '/infographic-database.png',
      description: 'Microsoft Fabric OneLake, Azure Databricks, Snowflake, Spark Structured Streaming, Unity Catalog governance, and AI-ready Medallion Lakehouses.',
      mobileDescription: 'Fabric, Databricks, Snowflake & governed pipelines.'
    },
    {
      icon: Code,
      title: 'App Development',
      mobileTitle: 'Web & Mobile',
      href: '/capabilities/app-development',
      badge: 'Includes Mobile',
      mobileBadge: 'iOS · Android',
      infographic: '/infographic-custom-apps.png',
      description: 'Full-stack React/Next.js web applications, Node/Python/.NET APIs, and native or cross-platform mobile apps (iOS, Android, React Native, Flutter, .NET MAUI).',
      mobileDescription: 'Full-stack web, APIs & iOS/Android mobile apps.'
    },
    {
      icon: Shield,
      title: 'Cybersecurity',
      mobileTitle: 'Cybersecurity',
      href: '/capabilities/cybersecurity',
      badge: 'SC-500 · Security+',
      mobileBadge: 'Zero Trust',
      infographic: '/infographic-cybersecurity.svg',
      description: 'Zero Trust Entra ID identity, Cloud Security Posture Management (CSPM), Microsoft Sentinel SIEM/SOC, DevSecOps pipelines, and SOC 2/HIPAA/PCI compliance.',
      mobileDescription: 'Zero Trust IAM, Sentinel SIEM, DevSecOps & GRC.'
    }
  ];

  const fallbackMobileIndustries = [
    { slug: 'ecommerce', name: 'eCommerce', icon: 'ShoppingCart' },
    { slug: 'public-sector', name: 'Public Sector', icon: 'Landmark' },
    { slug: 'marketing', name: 'Marketing', icon: 'Megaphone' },
    { slug: 'it', name: 'IT & Cloud', icon: 'Cpu' },
    { slug: 'healthcare', name: 'Healthcare', icon: 'Heart' },
    { slug: 'finance', name: 'Finance', icon: 'TrendingUp' },
  ];
  const mobileIndustries = industries.length > 0 ? industries.slice(0, 6) : fallbackMobileIndustries;

  const stats = [
    { number: '4 Pillars', label: 'Aligned Engineering Tracks' },
    { number: '6 Sectors', label: 'Regulated & Commercial Verticals' },
    { number: '99.95%', label: 'Production Platform SLA' },
    { number: '100%', label: 'Zero-Trust & IaC Governance' }
  ];

  return (
    <div className="w-full relative min-h-screen bg-background text-foreground transition-colors duration-300">
      <SEO
        title="CloudBaud - Platforms, Data, App Development & Cybersecurity Engineering"
        description="Enterprise engineering across Platforms Engineering, Data Engineering, App Development (Web & Mobile), and Cybersecurity — aligned with our Corporate Trainings for eCommerce, Public Sector, Marketing, IT, Healthcare, and Finance."
        canonical="/"
        structuredData={{
          "@context": "https://schema.org",
          "@type": "Organization",
          "name": "CloudBaud",
          "url": "https://cloudbaud.com",
          "logo": "https://cloudbaud.com/cloudbaud_logo_clean_1769644805025.png",
          "contactPoint": {
            "@type": "ContactPoint",
            "telephone": "+1-425-749-2101",
            "contactType": "sales"
          },
          "sameAs": [
            "https://www.linkedin.com/company/cloudbaud"
          ]
        }}
      />

      {/* Visual-First Mobile App Home (< 768px) */}
      <div className="md:hidden px-4 pt-3 pb-6 space-y-5">
        {/* 1. Visual Hero Card */}
        <section className="relative overflow-hidden rounded-3xl border border-[#4c1d95]/50 bg-gradient-to-br from-[#2b1240] via-[#1c0c2b] to-[#0f071c] p-4 text-white shadow-xl">
          <div
            className="absolute -right-10 -top-10 w-36 h-36 rounded-full opacity-35 blur-2xl pointer-events-none"
            style={{ background: 'radial-gradient(circle, #9333ea 0%, transparent 70%)' }}
          />
          <div className="relative z-10 space-y-3.5">
            <div className="grid grid-cols-4 gap-2">
              {corePillars.map((p) => {
                const Icon = p.icon;
                return (
                  <Link
                    key={p.href}
                    to={p.href}
                    aria-label={p.mobileTitle}
                    className="h-12 rounded-2xl border border-white/15 bg-white/10 backdrop-blur-sm flex items-center justify-center active:scale-95 transition-transform"
                  >
                    <Icon className="w-5 h-5 text-purple-200" />
                  </Link>
                );
              })}
            </div>

            <h1 className="text-[22px] font-bold leading-tight tracking-tight">
              Cloud, Data, Apps &amp; Security
            </h1>

            <div className="grid grid-cols-2 gap-2.5 pt-0.5">
              <Button
                asChild
                className="h-10 rounded-full bg-[#6d28d9] hover:bg-[#5b21b6] text-white font-semibold text-xs shadow-lg shadow-purple-900/40"
              >
                <Link to="/contact">
                  Get Started
                  <ArrowRight className="ml-1.5 w-3.5 h-3.5" />
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                className="h-10 rounded-full border-white/25 bg-white/5 hover:bg-white/10 text-white font-semibold text-xs"
              >
                <Link to="/capabilities">Capabilities</Link>
              </Button>
            </div>
          </div>
        </section>

        {/* 2. Core Pillars Infographic Carousel */}
        <MobileSnapCarousel
          title="Core Pillars"
          ariaLabel="Core engineering pillars"
          action={
            <Link to="/capabilities" className="text-xs font-semibold text-brand-blue inline-flex items-center gap-1">
              All
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          }
        >
          {corePillars.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <Link key={pillar.href} to={pillar.href} className="w-[82%] shrink-0 snap-center block">
                <MobileVisualTile
                  title={
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <Icon className="w-4 h-4 shrink-0 text-brand-blue" />
                      <span className="truncate">{pillar.mobileTitle}</span>
                    </span>
                  }
                  badge={pillar.mobileBadge}
                  imageSrc={pillar.infographic}
                  imageAlt={`${pillar.title} infographic`}
                >
                  <ArrowRight className="w-4 h-4 text-brand-blue" />
                </MobileVisualTile>
              </Link>
            );
          })}
        </MobileSnapCarousel>

        {/* 3. Visual KPI Rings Row */}
        <section className="grid grid-cols-3 gap-2.5" aria-label="Platform metrics">
          <MobileKpiRing value={99.95} max={100} centerText="99.95%" label="SLA" tone="ok" size={56} />
          <MobileKpiRing value={4} max={4} centerText="4" label="Tracks" tone="accent" size={56} />
          <MobileKpiRing value={6} max={6} centerText="6" label="Sectors" tone="warn" size={56} />
        </section>

        {/* 4. AI Agents Visual Banner */}
        <Link
          to="/ai-engineering"
          className="block rounded-2xl border border-[#4c1d95]/40 bg-gradient-to-r from-[#1f0d33] to-[#2e1065] overflow-hidden active:scale-[0.98] transition-transform"
        >
          <div className="flex items-center gap-3 p-3">
            <div className="w-20 h-16 rounded-xl bg-white/10 border border-white/10 p-1.5 flex items-center justify-center shrink-0 overflow-hidden">
              <img
                src="/infographic-ai.png"
                alt="Agentic AI workflow"
                className="w-full h-full object-contain"
                loading="lazy"
              />
            </div>
            <div className="flex-1 min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-purple-200 mb-0.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>Live Orchestration</span>
              </div>
              <div className="text-sm font-bold text-white truncate">Agentic AI</div>
            </div>
            <div className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/10 text-white text-xs font-semibold shrink-0">
              <span>Explore</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </div>
          </div>
        </Link>

        {/* 5. Industries 2×3 Visual Icon Grid */}
        <section className="space-y-2.5" aria-label="Industries">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="text-sm font-bold tracking-tight text-foreground">Industries</h2>
            <Link to="/industries" className="text-xs font-semibold text-brand-blue inline-flex items-center gap-1">
              All
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {mobileIndustries.map((ind) => {
              const IndIcon = industryIconMap[ind.icon] || Building2;
              return (
                <Link key={ind.slug} to={`/industries/${ind.slug}`} className="block">
                  <MobileVisualTile title={ind.name} icon={IndIcon}>
                    <ArrowRight className="w-3.5 h-3.5 text-muted-foreground" />
                  </MobileVisualTile>
                </Link>
              );
            })}
          </div>
        </section>

        {/* 6. Compact Action Strip */}
        <section className="rounded-2xl border border-border bg-card p-3.5 flex items-center justify-between gap-3">
          <div className="text-sm font-bold text-foreground truncate">Ready to build?</div>
          <Button
            asChild
            size="sm"
            className="rounded-full bg-brand-blue hover:bg-brand-blue/90 text-white font-semibold px-4 h-9 shrink-0"
          >
            <Link to="/contact">
              Contact us
              <ArrowRight className="ml-1.5 w-3.5 h-3.5" />
            </Link>
          </Button>
        </section>
      </div>

      {/* Desktop Portal Home (>= 768px — untouched) */}
      <div className="hidden md:block">
      {/* Hero Section */}
      <section className="portal-screen-section relative min-h-[calc(100dvh-var(--portal-header-height,57px))] flex flex-col justify-center items-center text-center px-4 sm:px-6 lg:px-8 py-4 sm:py-6 overflow-hidden">
        {/* Vanta Background Container */}
        <div ref={vantaRef} className="absolute inset-0 z-0 opacity-40 overflow-hidden pointer-events-none"></div>

        <AutoFitSection fitHeight activeOnlyOnCompact={false} topOffsetPx={76} minScale={0.65} className="w-full relative z-10">
        <div className="max-w-5xl mx-auto w-full relative z-10 flex flex-col items-center">
          <h1 className="text-2xl sm:text-4xl lg:text-5xl font-bold mb-2.5 sm:mb-3.5 leading-[1.12] tracking-tight text-foreground break-words animate-in fade-in slide-in-from-bottom-8 duration-700 delay-100">
            <ResponsiveCopy
              as="span"
              desktop={
                <>
                  Architecting <span className="text-[#6d28d9] dark:text-[#9333ea] drop-shadow-[0_0_10px_rgba(91,33,182,0.55)]">Mission-Critical</span> Cloud, Data, App &amp; Security Systems
                </>
              }
              mobile={
                <>
                  <span className="text-[#6d28d9] dark:text-[#9333ea] drop-shadow-[0_0_10px_rgba(91,33,182,0.55)] block">Mission-Critical</span>
                  <span className="block">Cloud, Data, App &amp; Security</span>
                </>
              }
            />
          </h1>

          <p className="text-sm sm:text-base lg:text-lg text-slate-600 dark:text-slate-300 mb-4 sm:mb-5 leading-snug max-w-3xl mx-auto animate-in fade-in slide-in-from-bottom-8 duration-700 delay-200">
            <ResponsiveCopy
              as="span"
              desktop={
                <>
                  Enterprise delivery across Platforms Engineering, Data Engineering, App Development (Web &amp; Mobile), and Cybersecurity.
                  <span className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1 block">Serving eCommerce, Public Sector, Marketing, IT, Healthcare &amp; Finance.</span>
                </>
              }
              mobile={
                <>
                  Platforms, Data, Web/Mobile Apps &amp; Cybersecurity
                  <span className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1 block">for eCommerce, Public Sector, Marketing, IT, Healthcare &amp; Finance.</span>
                </>
              }
            />
          </p>

          <div className="w-full sm:w-auto flex flex-col sm:flex-row gap-2.5 sm:gap-3.5 justify-center animate-in fade-in slide-in-from-bottom-8 duration-700 delay-300 mb-4 sm:mb-6">
            <Button
              asChild
              size="lg"
              className="w-full sm:w-auto h-auto bg-brand-blue hover:bg-brand-blue/80 text-white px-5 py-2.5 sm:px-7 sm:py-3 text-sm sm:text-base rounded-lg shadow-lg shadow-brand-blue/25 transition-all font-bold"
            >
              <Link to="/contact">
                <ResponsiveCopy as="span" desktop="Start Your Transformation" mobile="Get Started" />
                <ArrowRight className="ml-2 h-4 w-4 sm:h-5 sm:w-5" />
              </Link>
            </Button>
            <Button
              asChild
              variant="outline"
              size="lg"
              className="w-full sm:w-auto h-auto border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-white/5 px-5 py-2.5 sm:px-7 sm:py-3 text-sm sm:text-base rounded-lg transition-all"
            >
              <Link to="/capabilities">
                <ResponsiveCopy as="span" desktop="Platform Expertise" mobile="Capabilities" />
              </Link>
            </Button>
          </div>

          {/* Hero Dashboard Preview - Centered */}
          <div className="w-full max-w-4xl mx-auto animate-in fade-in slide-in-from-bottom-12 duration-1000 delay-400 text-left">
            <div className="relative group">
              <div className="absolute -inset-1 bg-gradient-to-r from-brand-blue to-brand-aqua rounded-2xl blur opacity-25 group-hover:opacity-50 transition duration-1000 group-hover:duration-200" />
              <div className="surface-dark relative bg-slate-900 ring-1 ring-slate-800 rounded-xl p-3.5 sm:p-4 shadow-2xl">
                <div className="flex items-center justify-between gap-2 mb-2.5 pb-2 border-b border-slate-800">
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-red-500" />
                    <div className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-yellow-500" />
                    <div className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-green-500" />
                  </div>
                  <div className="text-[11px] sm:text-xs text-slate-400 font-mono truncate">cloudbaud-platform-telemetry.sh</div>
                </div>
                <AutoFitSection minContentWidth={420} minScale={0.62} className="w-full">
                  <div className="space-y-1.5 font-mono text-[11px] sm:text-xs text-slate-300">
                    <div className="flex items-center justify-between gap-3 whitespace-nowrap"><span>{'>'} platforms_engineering: terraform + aks_clusters</span><span className="text-emerald-400 shrink-0">HEALTHY (99.95%)</span></div>
                    <div className="flex items-center justify-between gap-3 whitespace-nowrap"><span>{'>'} data_engineering: fabric_onelake + databricks_delta</span><span className="text-brand-blue shrink-0">SYNCED (2.4TB)</span></div>
                    <div className="flex items-center justify-between gap-3 whitespace-nowrap"><span>{'>'} app_development: web + ios_android_releases</span><span className="text-emerald-400 shrink-0">DEPLOYED</span></div>
                    <div className="flex items-center justify-between gap-3 whitespace-nowrap"><span>{'>'} cybersecurity: entra_zero_trust + sentinel_siem</span><span className="text-amber-400 shrink-0">PROTECTED</span></div>
                    <div className="mt-2.5 pt-2.5 border-t border-slate-800 flex justify-between items-end gap-3">
                      <div>
                        <div className="text-[11px] text-slate-400">Corporate Trainings</div>
                        <div className="text-base sm:text-lg font-bold text-white">4 Core Pillars · 6 Industries</div>
                      </div>
                      <div className="h-6 w-20 bg-gradient-to-t from-brand-blue/20 to-transparent relative overflow-hidden shrink-0">
                        <div className="absolute bottom-0 left-0 right-0 h-[60%] bg-brand-blue/40 animate-pulse" />
                      </div>
                    </div>
                  </div>
                </AutoFitSection>
              </div>
            </div>
          </div>
        </div>
        </AutoFitSection>
      </section>

      {/* Dynamic AI Showcase + Stats Strip (Managed via Control Pane) */}
      {content?.aiShowcase?.enabled ? (
        <section className="portal-screen-section surface-dark py-5 sm:py-7 px-4 sm:px-6 lg:px-8 bg-[#160a26] relative overflow-hidden border-y border-[#4c1d95]/60">
          <div className="absolute inset-0 opacity-20" style={{ backgroundImage: 'radial-gradient(circle at 2px 2px, rgba(109, 40, 217, 0.28) 1px, transparent 0)', backgroundSize: '32px 32px' }}></div>
          <AutoFitSection fitHeight activeOnlyOnCompact={false} topOffsetPx={76} minScale={0.72} className="w-full relative z-10">
          <div className="max-w-7xl mx-auto relative z-10">
            <div className="flex flex-col md:flex-row items-center gap-6 md:gap-8">
              <div className="flex-1 space-y-3 sm:space-y-4 w-full">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-brand-blue/10 border border-brand-blue/20 text-brand-blue text-xs sm:text-sm font-semibold">
                  <Brain className="w-4 h-4" />
                  <span>{content.aiShowcase.highlight || "New Capability"}</span>
                </div>
                <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-white leading-tight">
                  {content.aiShowcase.title}
                </h2>
                <p className="text-sm sm:text-base lg:text-lg text-slate-300 leading-relaxed">
                  {content.aiShowcase.description}
                </p>
                <div className="flex gap-4 pt-1 sm:pt-2">
                  <Button asChild className="w-full sm:w-auto bg-brand-blue hover:bg-brand-blue/80 text-white font-bold h-10 px-6">
                    <Link to="/ai-engineering">
                      Explore AI Agents
                      <ArrowRight className="ml-2 w-4 h-4" />
                    </Link>
                  </Button>
                </div>
              </div>
              {/* Visual Representation of Agentic Workflow */}
              <div className="flex-1 w-full relative">
                <div className="relative bg-slate-900 rounded-xl border border-slate-800 p-4 sm:p-5 overflow-hidden shadow-2xl group">
                  <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-brand-blue to-brand-aqua"></div>
                  <div className="flex flex-col gap-3">
                    <div className="flex items-center justify-between border-b border-slate-800 pb-2.5 sm:pb-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-7 h-7 rounded-full bg-brand-blue/20 flex items-center justify-center shrink-0">
                          <Bot className="w-4 h-4 text-brand-blue" />
                        </div>
                        <span className="font-mono text-xs sm:text-sm text-slate-400 truncate">Agent_Orchestrator_v2</span>
                      </div>
                      <span className="flex h-2 w-2 rounded-full bg-green-500 animate-pulse shrink-0"></span>
                    </div>
                    <div className="space-y-2.5 font-mono text-xs md:text-sm">
                      <div className="flex flex-wrap gap-2 items-center text-slate-300">
                        <span className="text-slate-500 shrink-0">INPUT:</span>
                        <span className="bg-slate-800 px-2 py-1 rounded text-brand-aqua break-words">"Analyze tax implications for 2024 hiring plan"</span>
                      </div>
                      <div className="flex flex-col sm:flex-row gap-2 items-start text-slate-300">
                        <span className="text-slate-500 sm:mt-0.5 shrink-0">PLAN:</span>
                        <div className="space-y-1">
                          <div className="flex items-center gap-2"><CheckCircle className="w-3 h-3 text-green-500 shrink-0" /> <span>Retrieve payroll data (Access: Granted)</span></div>
                          <div className="flex items-center gap-2"><CheckCircle className="w-3 h-3 text-green-500 shrink-0" /> <span>Query IRS guidelines (RAG Vector DB)</span></div>
                          <div className="flex items-center gap-2"><div className="w-3 h-3 border border-slate-500 rounded-full animate-spin border-t-transparent shrink-0"></div> <span>Simulating fiscal scenarios...</span></div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6 sm:mt-8 pt-5 sm:pt-6 border-t border-white/10 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              {stats.map((stat, index) => (
                <div key={index} className="text-center p-3 sm:p-4 rounded-xl bg-white/5 border border-white/10">
                  <div className="text-xl sm:text-2xl lg:text-3xl font-bold text-purple-300 mb-0.5">
                    {stat.number}
                  </div>
                  <div className="text-slate-300 font-medium text-xs sm:text-sm">
                    {stat.label}
                  </div>
                </div>
              ))}
            </div>
          </div>
          </AutoFitSection>
        </section>
      ) : (
        <section className="py-6 sm:py-8 px-4 sm:px-6 lg:px-8 bg-[#160a26] border-y border-[#4c1d95]/60">
          <div className="max-w-7xl mx-auto grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {stats.map((stat, index) => (
              <div key={index} className="text-center p-3 sm:p-4 rounded-xl bg-white/5 border border-white/10">
                <div className="text-xl sm:text-2xl lg:text-3xl font-bold text-purple-300 mb-0.5">
                  {stat.number}
                </div>
                <div className="text-slate-300 font-medium text-xs sm:text-sm">
                  {stat.label}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Core Engineering Pillars Section (Aligned with Corporate Trainings) */}
      <section className="portal-screen-section py-5 sm:py-7 px-4 sm:px-6 lg:px-8 bg-background transition-colors">
        <div className="max-w-7xl mx-auto w-full">
          <div className="text-center mb-4 sm:mb-5">
            <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-foreground mb-2 font-serif">
              <ResponsiveCopy as="span" desktop="Four Core Engineering Pillars" mobile="Core Capabilities" />
            </h2>
            <div className="w-16 h-1 bg-brand-blue mx-auto mb-2.5 shadow-[0_0_10px_rgba(109,40,217,0.55)]"></div>
            <ResponsiveCopy
              as="p"
              className="text-slate-600 dark:text-slate-300 text-sm sm:text-base max-w-3xl mx-auto"
              desktop="Our consulting capabilities are directly aligned with our four Corporate Trainings tracks."
              mobile="Aligned with our four Corporate Trainings."
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
            {corePillars.map((pillar) => (
              <Link
                key={pillar.href}
                to={pillar.href}
                className="p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/30 hover:bg-slate-50 dark:hover:bg-slate-900/50 hover:shadow-2xl dark:hover:border-brand-blue/40 transition-all duration-300 shadow-sm dark:shadow-none group flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 bg-brand-blue/10 rounded-lg flex items-center justify-center shrink-0 group-hover:bg-brand-blue/20 transition-colors">
                        <pillar.icon className="w-4 h-4 sm:w-5 sm:h-5 text-brand-blue" />
                      </div>
                      <h3 className="text-base sm:text-lg font-bold text-foreground group-hover:text-brand-blue transition-colors truncate">
                        <ResponsiveCopy as="span" desktop={pillar.title} mobile={pillar.mobileTitle} />
                      </h3>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-brand-blue/10 text-brand-blue border border-brand-blue/20 shrink-0">
                      {pillar.badge}
                    </span>
                  </div>
                  <ResponsiveCopy
                    as="p"
                    className="text-slate-600 dark:text-slate-400 leading-snug text-xs sm:text-sm line-clamp-2"
                    desktop={pillar.description}
                    mobile={pillar.mobileDescription}
                  />
                </div>
                <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs sm:text-sm font-semibold text-brand-blue">
                  <span>Explore {pillar.title}</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Industries We Serve Section */}
      {industries.length > 0 && (
        <section className="portal-screen-section py-5 sm:py-7 px-4 sm:px-6 lg:px-8 bg-slate-50 dark:bg-slate-900/20 border-t border-slate-100 dark:border-slate-900 transition-colors">
          <div className="max-w-7xl mx-auto w-full">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-4 sm:mb-6">
              <div>
                <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-foreground mb-1 font-serif">Industries We Serve</h2>
                <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 max-w-2xl">
                  Domain-contextualized engineering across eCommerce, Public Sector, Marketing, IT, Healthcare, and Finance.
                </p>
              </div>
              <Link to="/industries" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-blue hover:underline shrink-0">
                View All Industries
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
              {industries.map((ind) => {
                const IndIcon = industryIconMap[ind.icon] || Building2;
                return (
                  <Link
                    key={ind.slug}
                    to={`/industries/${ind.slug}`}
                    className="p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 hover:border-brand-blue/50 hover:shadow-lg transition-all group flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center gap-2.5 mb-2">
                        <div className="w-9 h-9 rounded-lg bg-brand-blue/10 flex items-center justify-center shrink-0">
                          <IndIcon className="w-4 h-4 text-brand-blue" />
                        </div>
                        <h3 className="text-base font-bold text-foreground group-hover:text-brand-blue transition-colors">{ind.name}</h3>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 line-clamp-2">{ind.description}</p>
                    </div>
                    <div className="mt-3 flex items-center text-xs font-semibold text-brand-blue">
                      <span>Explore {ind.name}</span>
                      <ArrowRight className="w-3.5 h-3.5 ml-1 group-hover:translate-x-1 transition-transform" />
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* CTA Section */}
      <section className="portal-screen-section-final py-8 sm:py-10 px-4 sm:px-6 lg:px-8 bg-slate-50 dark:bg-slate-950 overflow-hidden relative border-t border-slate-100 dark:border-slate-900 transition-colors">
        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-brand-blue to-brand-aqua"></div>
        <AutoFitSection fitHeight activeOnlyOnCompact={false} topOffsetPx={120} minScale={0.75} className="w-full">
        <div className="max-w-4xl mx-auto text-center">
          <h2 className="text-2xl sm:text-4xl lg:text-5xl font-bold text-foreground mb-4 sm:mb-5 leading-tight">
            <ResponsiveCopy
              as="span"
              desktop={
                <>
                  Ready to build the future of <br className="hidden sm:inline" /><span className="text-brand-aqua underline decoration-brand-blue/50 underline-offset-8">your business?</span>
                </>
              }
              mobile={
                <>
                  Ready to scale <span className="text-brand-aqua">your platform?</span>
                </>
              }
            />
          </h2>
          <ResponsiveCopy
            as="p"
            className="text-sm sm:text-lg text-slate-600 dark:text-slate-300 mb-6 sm:mb-8 max-w-2xl mx-auto"
            desktop="Contact us today to discuss your vision and learn how our engineering prowess can turn it into reality."
            mobile="Talk to our engineers about your roadmap."
          />
          <div className="w-full sm:w-auto flex flex-col sm:flex-row gap-3 sm:gap-5 justify-center">
            <Button
              asChild
              size="lg"
              className="w-full sm:w-auto h-auto bg-brand-blue hover:bg-brand-blue/80 text-white px-6 py-3 sm:px-8 sm:py-4 text-base sm:text-lg rounded-lg shadow-xl shadow-brand-blue/25 font-bold"
            >
              <Link to="/contact">
                <ResponsiveCopy as="span" desktop="Get in Touch" mobile="Contact Us" />
                <ArrowRight className="ml-2 h-5 w-5" />
              </Link>
            </Button>
            <Button
              asChild
              variant="outline"
              size="lg"
              className="w-full sm:w-auto h-auto border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-white/5 px-6 py-3 sm:px-8 sm:py-4 text-base sm:text-lg rounded-lg font-bold transition-all"
            >
              <Link to="/about">
                <ResponsiveCopy as="span" desktop="Our Company" mobile="About" />
              </Link>
            </Button>
          </div>
        </div>
        </AutoFitSection>
      </section>
      </div>
    </div>
  );
};

export default HomePage;
