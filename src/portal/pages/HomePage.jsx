import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import * as THREE from 'three';
import GLOBE from 'vanta/dist/vanta.globe.min.js';
import { ArrowRight, Code, Cloud, Server, Smartphone, Database, Award, Users, CheckCircle, TrendingUp, Brain, Building, Shield, Activity, BarChart3, Terminal, Bot } from 'lucide-react';
import { Button } from '@/shared/ui/button';
import { useTheme } from 'next-themes';
import { useContent } from '@/context/ContentContext';
import SEO from '@/components/common/SEO';
import { AutoFitSection, ResponsiveCopy } from 'synolic.core/blueprints';
import TechnologyStack from '@/components/common/TechnologyStack';
import TrustedBy from '@/components/home/TrustedBy';

const HomePage = () => {
  const vantaRef = useRef(null);
  const { theme } = useTheme();
  const contentContext = useContent();

  console.log('HomePage Render - ContentContext:', contentContext);
  const content = contentContext?.content || {}; // Fallback if context is missing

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
        color: 0x00d2ff,
        color2: 0x29ff7e,
        size: isMobile ? 0.75 : 1.1,
        backgroundColor: theme === 'dark' ? 0x010816 : 0xffffff,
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

  const services = [
    {
      icon: Activity,
      title: 'Platform Operations',
      mobileTitle: 'Operations',
      description: 'Ensuring 99.9% availability for mission-critical Databricks environments through proactive monitoring and RCA.',
      mobileDescription: '99.9% Databricks uptime & monitoring.'
    },
    {
      icon: TrendingUp,
      title: 'Cost & Performance',
      mobileTitle: 'Cost & Speed',
      description: 'Optimizing cluster configurations and Spark jobs to reduce TCO while maximizing throughput.',
      mobileDescription: 'Faster Spark jobs with lower cloud TCO.'
    },
    {
      icon: Shield,
      title: 'Security & Governance',
      mobileTitle: 'Governance',
      description: 'Implementing Unity Catalog for robust access control, lineage, and compliance in healthcare data.',
      mobileDescription: 'Unity Catalog access, lineage & compliance.'
    },
    {
      icon: Terminal,
      title: 'Developer Enablement',
      mobileTitle: 'Dev Enablement',
      description: 'Building CI/CD pipelines (Terraform) and tooling to empower data engineering teams.',
      mobileDescription: 'Terraform CI/CD and engineering tooling.'
    },
    {
      icon: Database,
      title: 'Healthcare Intelligence',
      mobileTitle: 'Healthcare Data',
      description: 'Expert handling of healthcare insurance feeds, claims data, and regulatory compliance requirements.',
      mobileDescription: 'Compliant claims & insurance data feeds.'
    }
  ];

  const stats = [
    { number: '5+ Years', label: 'Platform Engineering' },
    { number: '1000+', label: 'Pipelines Optimized' },
    { number: '30%', label: 'Avg Cost Reduction' },
    { number: '100%', label: 'Unity Catalog Adoption' }
  ];

  return (
    <div className="w-full relative min-h-screen bg-background text-foreground transition-colors duration-300">
      <SEO
        title="CloudBaud - Intelligent Systems Engineering"
        description="Hire expert AI Engineers for custom ML/LLM solutions. We build production-grade RAG systems, AI agents, and scalable data platforms on Azure Databricks. Specializing in Healthcare & Finance."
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

      {/* Hero Section */}
      <section className="relative min-h-[auto] md:min-h-[85vh] flex flex-col justify-center items-center text-center px-4 sm:px-6 lg:px-8 pt-6 sm:pt-12 md:pt-16 pb-6 sm:pb-12 overflow-hidden">
        {/* Vanta Background Container */}
        <div ref={vantaRef} className="absolute inset-0 z-0 opacity-40 overflow-hidden pointer-events-none"></div>

        <AutoFitSection fitHeight topOffsetPx={72} minScale={0.5} className="w-full relative z-10">
        <div className="max-w-5xl mx-auto w-full relative z-10 flex flex-col items-center">
          <h1 className="text-[28px] sm:text-5xl md:text-6xl lg:text-7xl font-bold mb-4 sm:mb-6 leading-[1.15] sm:leading-tight text-foreground break-words animate-in fade-in slide-in-from-bottom-8 duration-700 delay-100">
            <ResponsiveCopy
              as="span"
              desktop={
                <>
                  Architecting <span className="text-brand-blue drop-shadow-[0_0_8px_rgba(0,210,255,0.5)]">Mission-Critical</span> Data Platforms
                </>
              }
              mobile={
                <>
                  <span className="text-brand-blue drop-shadow-[0_0_8px_rgba(0,210,255,0.5)] block">Mission-Critical</span>
                  <span className="block">Data Platforms</span>
                </>
              }
            />
          </h1>

          <p className="text-[15px] sm:text-xl md:text-2xl text-slate-600 dark:text-slate-300 mb-6 sm:mb-10 leading-snug sm:leading-relaxed max-w-3xl mx-auto animate-in fade-in slide-in-from-bottom-8 duration-700 delay-200">
            <ResponsiveCopy
              as="span"
              desktop={
                <>
                  Balancing operational excellence, governance, and developer enablement on Azure Databricks.
                  <br className="hidden sm:inline" />
                  <span className="text-sm sm:text-base text-slate-500 dark:text-slate-400 mt-2 block">Specializing in Healthcare Data &amp; Insurance Feeds.</span>
                </>
              }
              mobile={
                <>
                  Azure Databricks governance &amp; delivery
                  <span className="text-sm text-slate-500 dark:text-slate-400 mt-1 block">for Healthcare &amp; Insurance platforms.</span>
                </>
              }
            />
          </p>

          <div className="w-full sm:w-auto flex flex-col sm:flex-row gap-3 sm:gap-4 justify-center animate-in fade-in slide-in-from-bottom-8 duration-700 delay-300 mb-8 sm:mb-12">
            <Button
              asChild
              size="lg"
              className="w-full sm:w-auto h-auto bg-brand-blue hover:bg-brand-blue/80 text-black px-6 py-3.5 sm:px-8 sm:py-5 text-base sm:text-lg rounded-lg shadow-lg shadow-brand-blue/20 transition-all font-bold"
            >
              <Link to="/contact">
                <ResponsiveCopy as="span" desktop="Start Your Transformation" mobile="Get Started" />
                <ArrowRight className="ml-2 h-5 w-5" />
              </Link>
            </Button>
            <Button
              asChild
              variant="outline"
              size="lg"
              className="w-full sm:w-auto h-auto border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-white/5 px-6 py-3.5 sm:px-8 sm:py-5 text-base sm:text-lg rounded-lg transition-all"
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
              <div className="surface-dark relative bg-slate-900 ring-1 ring-slate-800 rounded-xl p-4 sm:p-6 shadow-2xl">
                <div className="flex items-center justify-between gap-2 mb-4 border-b border-slate-800 pb-3 sm:pb-4">
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-red-500" />
                    <div className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-yellow-500" />
                    <div className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full bg-green-500" />
                  </div>
                  <div className="text-[11px] sm:text-xs text-slate-400 font-mono truncate">databricks-platform-monitor.bash</div>
                </div>
                <AutoFitSection minContentWidth={420} minScale={0.62} className="w-full">
                  <div className="space-y-2 font-mono text-xs sm:text-sm text-slate-300">
                    <div className="flex items-center justify-between gap-3 whitespace-nowrap"><span>{'>'} checking_cluster_health...</span><span className="text-emerald-400 shrink-0">OK</span></div>
                    <div className="flex items-center justify-between gap-3 whitespace-nowrap"><span>{'>'} optimizing_delta_tables...</span><span className="text-brand-blue shrink-0">COMPLETED (2.4TB)</span></div>
                    <div className="flex items-center justify-between gap-3 whitespace-nowrap"><span>{'>'} enforcing_unity_catalog...</span><span className="text-emerald-400 shrink-0">SECURE</span></div>
                    <div className="flex items-center justify-between gap-3 whitespace-nowrap"><span>{'>'} analyzing_cost_metrics...</span><span className="text-amber-400 shrink-0">SAVINGS DETECTED</span></div>
                    <div className="mt-4 pt-4 border-t border-slate-800 flex justify-between items-end gap-3">
                      <div>
                        <div className="text-xs text-slate-400">Current Throughput</div>
                        <div className="text-lg sm:text-xl font-bold text-white">4.2 GB/s</div>
                      </div>
                      <div className="h-8 w-20 sm:w-24 bg-gradient-to-t from-brand-blue/20 to-transparent relative overflow-hidden shrink-0">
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

      {/* Dynamic AI Showcase Section (Managed via Control Pane) */}
      {content?.aiShowcase?.enabled && (
        <section className="surface-dark py-12 sm:py-16 px-4 sm:px-6 lg:px-8 bg-[#020617] relative overflow-hidden border-y border-brand-blue/20">
          <div className="absolute inset-0 bg-[url('https://grainy-gradients.vercel.app/noise.svg')] opacity-20 brightness-100 contrast-150 mix-blend-overlay"></div>
          <AutoFitSection fitHeight topOffsetPx={72} minScale={0.54} className="w-full relative z-10">
          <div className="max-w-7xl mx-auto relative z-10 flex flex-col md:flex-row items-center gap-8 md:gap-12">
            <div className="flex-1 space-y-5 sm:space-y-6 w-full">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-brand-blue/10 border border-brand-blue/20 text-brand-blue text-xs sm:text-sm font-semibold mb-2">
                <Brain className="w-4 h-4" />
                <span>{content.aiShowcase.highlight || "New Capability"}</span>
              </div>
              <h2 className="text-2xl sm:text-4xl md:text-5xl font-bold text-white leading-tight">
                {content.aiShowcase.title}
              </h2>
              <p className="text-base sm:text-xl text-slate-300 leading-relaxed">
                {content.aiShowcase.description}
              </p>
              <div className="flex gap-4 pt-2 sm:pt-4">
                <Button asChild className="w-full sm:w-auto bg-brand-blue hover:bg-brand-blue/80 text-black font-bold h-12 px-8">
                  <Link to="/ai-engineering">
                    Explore AI Agents
                    <ArrowRight className="ml-2 w-4 h-4" />
                  </Link>
                </Button>
              </div>
            </div>
            {/* Visual Representation of Agentic Workflow */}
            <div className="flex-1 w-full relative">
              <div className="relative sm:aspect-video bg-slate-900 rounded-xl border border-slate-800 p-4 sm:p-6 overflow-hidden shadow-2xl group">
                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-brand-blue to-brand-aqua"></div>
                <div className="flex flex-col gap-4">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-3 sm:pb-4">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-brand-blue/20 flex items-center justify-center shrink-0">
                        <Bot className="w-4 h-4 text-brand-blue" />
                      </div>
                      <span className="font-mono text-xs sm:text-sm text-slate-400 truncate">Agent_Orchestrator_v2</span>
                    </div>
                    <span className="flex h-2 w-2 rounded-full bg-green-500 animate-pulse shrink-0"></span>
                  </div>
                  <div className="space-y-3 font-mono text-xs md:text-sm">
                    <div className="flex flex-wrap gap-2 sm:gap-3 items-center text-slate-300">
                      <span className="text-slate-500 shrink-0">INPUT:</span>
                      <span className="bg-slate-800 px-2 py-1 rounded text-brand-aqua break-words">"Analyze tax implications for 2024 hiring plan"</span>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2 sm:gap-3 items-start text-slate-300">
                      <span className="text-slate-500 sm:mt-1 shrink-0">PLAN:</span>
                      <div className="space-y-1.5">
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
          </AutoFitSection>
        </section>
      )}

      {/* Stats Section */}
      <section className="py-10 sm:py-12 px-4 sm:px-6 lg:px-8 bg-background transition-colors">
        <AutoFitSection fitHeight topOffsetPx={72} minScale={0.65} className="w-full">
        <div className="max-w-7xl mx-auto">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6 lg:gap-8">
            {stats.map((stat, index) => (
              <div key={index} className="text-center p-4 sm:p-6 rounded-2xl bg-slate-50 dark:bg-slate-900/20 border border-slate-100 dark:border-slate-800">
                <div className="text-2xl sm:text-4xl md:text-5xl font-bold text-brand-blue mb-1.5 sm:mb-2 drop-shadow-[0_0_10px_rgba(0,210,255,0.3)]">
                  {stat.number}
                </div>
                <div className="text-slate-600 dark:text-slate-400 font-medium text-xs sm:text-sm">
                  {stat.label}
                </div>
              </div>
            ))}
          </div>
        </div>
        </AutoFitSection>
      </section>

      {/* Expertise Section */}
      <section className="py-12 sm:py-16 px-4 sm:px-6 lg:px-8 bg-background transition-colors">
        <div className="max-w-7xl mx-auto">
          <div className="text-center mb-10 sm:mb-16">
            <h2 className="text-2xl sm:text-4xl md:text-5xl font-bold text-foreground mb-4 sm:mb-6 font-serif">
              <ResponsiveCopy as="span" desktop="Core Responsibilities" mobile="What We Deliver" />
            </h2>
            <div className="w-20 h-1 bg-brand-aqua mx-auto mb-6 sm:mb-8 shadow-[0_0_10px_rgba(41,255,126,0.5)]"></div>
            <ResponsiveCopy
              as="p"
              className="text-slate-600 dark:text-slate-300 text-base sm:text-xl max-w-2xl mx-auto"
              desktop="Delivering stability and innovation across the entire data platform lifecycle."
              mobile="Reliability and speed across your data stack."
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6 lg:gap-10">
            {services.map((service, index) => (
              <div
                key={index}
                className="p-5 sm:p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/30 hover:bg-slate-50 dark:hover:bg-slate-900/50 hover:shadow-2xl dark:hover:border-brand-blue/30 transition-all duration-300 shadow-sm dark:shadow-none group"
              >
                <div className="w-12 h-12 sm:w-14 sm:h-14 bg-brand-blue/10 rounded-xl flex items-center justify-center mb-4 sm:mb-6 group-hover:bg-brand-blue/20 transition-colors">
                  <service.icon className="h-6 w-6 sm:h-7 sm:w-7 text-brand-blue" />
                </div>
                <h3 className="text-xl sm:text-2xl font-bold text-foreground mb-2.5 sm:mb-4">
                  <ResponsiveCopy as="span" desktop={service.title} mobile={service.mobileTitle} />
                </h3>
                <ResponsiveCopy
                  as="p"
                  className="text-slate-600 dark:text-slate-400 leading-relaxed text-sm sm:text-lg"
                  desktop={service.description}
                  mobile={service.mobileDescription}
                  expandable
                />
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Technology Stack Section */}
      <section className="py-12 sm:py-16 px-4 sm:px-6 lg:px-8 bg-slate-50 dark:bg-slate-900/30 transition-colors">
        <div className="max-w-7xl mx-auto">
          <TechnologyStack />
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-12 sm:py-16 px-4 sm:px-6 lg:px-8 bg-slate-50 dark:bg-slate-950 overflow-hidden relative border-t border-slate-100 dark:border-slate-900 transition-colors">
        <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-brand-blue to-brand-aqua"></div>
        <AutoFitSection fitHeight topOffsetPx={72} minScale={0.58} className="w-full">
        <div className="max-w-4xl mx-auto text-center">
          <h2 className="text-2xl sm:text-4xl md:text-5xl font-bold text-foreground mb-6 sm:mb-8 leading-tight">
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
            className="text-base sm:text-xl text-slate-600 dark:text-slate-300 mb-8 sm:mb-12 max-w-2xl mx-auto"
            desktop="Contact us today to discuss your vision and learn how our engineering prowess can turn it into reality."
            mobile="Talk to our engineers about your roadmap."
          />
          <div className="w-full sm:w-auto flex flex-col sm:flex-row gap-3 sm:gap-6 justify-center">
            <Button
              asChild
              size="lg"
              className="w-full sm:w-auto h-auto bg-brand-blue hover:bg-brand-blue/80 text-black px-6 py-4 sm:px-10 sm:py-6 text-base sm:text-xl rounded-lg shadow-xl shadow-brand-blue/20 font-bold"
            >
              <Link to="/contact">
                <ResponsiveCopy as="span" desktop="Get in Touch" mobile="Contact Us" />
                <ArrowRight className="ml-2 h-5 w-5 sm:h-6 sm:w-6" />
              </Link>
            </Button>
            <Button
              asChild
              variant="outline"
              size="lg"
              className="w-full sm:w-auto h-auto border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-white/5 px-6 py-4 sm:px-10 sm:py-6 text-base sm:text-xl rounded-lg font-bold transition-all"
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
  );
};

export default HomePage;
