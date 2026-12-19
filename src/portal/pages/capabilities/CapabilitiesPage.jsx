import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
    ArrowRight,
    GraduationCap
} from 'lucide-react';
import { MobileSnapCarousel, MobileVisualTile } from 'synolic.core/blueprints';
import { Button } from '@/shared/ui/button';
import SEO from '@/components/common/SEO';

import { primaryBootcampCapabilities, deliveryModels } from '@/workspace/data/capabilities';

const CapabilitiesPage = () => {
    const [activeSlug, setActiveSlug] = useState(primaryBootcampCapabilities[0]?.slug || '');
    const activeCap =
        primaryBootcampCapabilities.find((c) => c.slug === activeSlug) ||
        primaryBootcampCapabilities[0];
    const ActiveIcon = activeCap?.icon;

    const shortLabelFor = (cap) => {
        const t = String(cap?.title || '');
        if (t.toLowerCase().includes('platform')) return 'Platforms';
        if (t.toLowerCase().includes('data')) return 'Data';
        if (t.toLowerCase().includes('app')) return 'Apps';
        if (t.toLowerCase().includes('cyber') || t.toLowerCase().includes('security')) return 'Security';
        return t.split(' ')[0] || t;
    };

    return (
        <div className="min-h-screen bg-background text-foreground transition-colors duration-300">
            <SEO
                title="Capabilities — Platforms, Data, App Development & Cybersecurity | CloudBaud"
                description="Enterprise capabilities aligned with our Corporate Trainings: Platforms Engineering, Data Engineering, App Development (including Mobile), and Cybersecurity."
                keywords="platforms engineering, data engineering, app development, mobile development, cybersecurity, corporate trainings, Azure, Databricks, Kubernetes"
                canonical="/capabilities"
            />
            {/* Visual-First Mobile View (< 768px) */}
            <div className="md:hidden px-4 pt-4 pb-6 space-y-5">
                <div className="flex items-center justify-between gap-2">
                    <h1 className="text-xl font-bold tracking-tight text-foreground">Capabilities</h1>
                    <a
                        href="https://seattle-technical.com"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-border bg-card text-[11px] font-semibold text-brand-blue"
                    >
                        <GraduationCap className="w-3.5 h-3.5" />
                        <span>Trainings</span>
                    </a>
                </div>

                {/* Horizontal Pill Selector */}
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                    {primaryBootcampCapabilities.map((cap) => {
                        const selected = cap.slug === activeCap?.slug;
                        const CapIcon = cap.icon;
                        return (
                            <button
                                key={cap.slug}
                                type="button"
                                onClick={() => setActiveSlug(cap.slug)}
                                className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold transition-colors cursor-pointer ${
                                    selected
                                        ? 'bg-brand-blue text-white border-brand-blue'
                                        : 'bg-card text-foreground border-border'
                                }`}
                            >
                                {CapIcon && <CapIcon className="w-3.5 h-3.5" />}
                                <span>{shortLabelFor(cap)}</span>
                            </button>
                        );
                    })}
                </div>

                {/* Featured Active Track Visual Card */}
                {activeCap && (
                    <div className="rounded-3xl border border-border bg-card overflow-hidden shadow-sm">
                        <div className="p-3.5 bg-neutral-900 text-white flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-9 h-9 rounded-xl bg-brand-blue/25 border border-brand-blue/40 flex items-center justify-center shrink-0">
                                    {ActiveIcon && <ActiveIcon className="w-5 h-5 text-purple-200" />}
                                </div>
                                <span className="text-sm font-bold truncate">{activeCap.title}</span>
                            </div>
                            {activeCap.badge && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/10 text-purple-200 shrink-0">
                                    {activeCap.badge}
                                </span>
                            )}
                        </div>
                        <div className="aspect-[16/10] bg-background p-3 flex items-center justify-center">
                            <img
                                src={activeCap.infographic}
                                alt={`${activeCap.title} infographic`}
                                className="w-full h-full object-contain"
                            />
                        </div>
                        <div className="p-3.5 border-t border-border grid grid-cols-2 gap-2.5">
                            <Button asChild variant="outline" className="rounded-full h-9 text-xs font-semibold">
                                <Link to={`/capabilities/${activeCap.slug}`}>Explore</Link>
                            </Button>
                            <Button asChild className="rounded-full h-9 text-xs font-semibold bg-brand-blue hover:bg-brand-blue/90 text-white">
                                <Link to="/contact">
                                    Start
                                    <ArrowRight className="ml-1 w-3.5 h-3.5" />
                                </Link>
                            </Button>
                        </div>
                    </div>
                )}

                {/* Swipeable Deck of All 4 Tracks */}
                <MobileSnapCarousel title="All Tracks" ariaLabel="All capability tracks">
                    {primaryBootcampCapabilities.map((cap) => {
                        const CapIcon = cap.icon;
                        return (
                            <Link key={cap.id} to={`/capabilities/${cap.slug}`} className="w-[74%] shrink-0 snap-center block">
                                <MobileVisualTile
                                    title={
                                        <span className="inline-flex items-center gap-1.5 min-w-0">
                                            {CapIcon && <CapIcon className="w-3.5 h-3.5 text-brand-blue shrink-0" />}
                                            <span className="truncate">{shortLabelFor(cap)}</span>
                                        </span>
                                    }
                                    imageSrc={cap.infographic}
                                    imageAlt={`${cap.title} preview`}
                                >
                                    <ArrowRight className="w-3.5 h-3.5 text-brand-blue" />
                                </MobileVisualTile>
                            </Link>
                        );
                    })}
                </MobileSnapCarousel>

                {/* Delivery Models 3-Column Icon Tiles */}
                <section className="space-y-2.5" aria-label="Delivery models">
                    <h2 className="text-sm font-bold text-foreground px-0.5">Delivery Models</h2>
                    <div className="grid grid-cols-3 gap-2">
                        {deliveryModels.slice(0, 3).map((model, idx) => {
                            const ModelIcon = model.icon;
                            const compactTitle = String(model.title || '').split(' ').slice(0, 2).join(' ');
                            return (
                                <div
                                    key={idx}
                                    className="rounded-2xl border border-border bg-card p-3 flex flex-col items-center text-center gap-2"
                                >
                                    <div className="w-10 h-10 rounded-xl bg-brand-blue/10 flex items-center justify-center">
                                        {ModelIcon && <ModelIcon className="w-5 h-5 text-brand-blue" />}
                                    </div>
                                    <span className="text-[11px] font-bold leading-tight text-foreground">{compactTitle}</span>
                                </div>
                            );
                        })}
                    </div>
                </section>
            </div>

            {/* Desktop Capabilities View (>= 768px — untouched) */}
            <div className="hidden md:block">
            {/* Hero Section */}
            <section className="py-12 px-4 sm:px-6 lg:px-8 bg-slate-50 dark:bg-slate-900/30 border-b border-gray-200 dark:border-slate-800">
                <div className="max-w-7xl mx-auto">
                    <div className="max-w-3xl">
                        <h1 className="text-4xl md:text-5xl font-bold mb-4 text-gray-900 dark:text-white tracking-tight">
                            Our Capabilities
                        </h1>
                        <p className="text-lg text-gray-600 dark:text-slate-400 leading-relaxed">
                            Four integrated engineering disciplines — Platforms Engineering, Data Engineering, App Development (Web &amp; Mobile), and Cybersecurity — aligned directly with our Corporate Trainings.
                        </p>
                    </div>
                    <div className="mt-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-lg bg-brand-blue/10 flex items-center justify-center shrink-0">
                                <GraduationCap className="w-5 h-5 text-brand-blue" />
                            </div>
                            <p className="text-sm text-gray-700 dark:text-slate-300">
                                <span className="font-semibold text-gray-900 dark:text-white">Corporate Trainings:</span>{' '}
                                Platforms Engineering, Data Engineering, App Development (includes mobile), and Cybersecurity.
                            </p>
                        </div>
                        <a
                            href="https://seattle-technical.com"
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-blue hover:underline shrink-0"
                        >
                            seattle-technical.com
                            <ArrowRight className="w-4 h-4" />
                        </a>
                    </div>
                </div>
            </section>

            {/* Technical Capabilities (4 Aligned Pillars in 2x2 Grid) */}
            <section className="py-12 px-4 sm:px-6 lg:px-8">
                <div className="max-w-7xl mx-auto">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                        {primaryBootcampCapabilities.map((capability) => {
                            const Icon = capability.icon;
                            const topSubCaps = (capability.capabilities || []).slice(0, 4);
                            return (
                                <div
                                    key={capability.id}
                                    className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-xl overflow-hidden hover:shadow-xl transition-all duration-300 group transform hover:-translate-y-1 relative flex flex-col"
                                >
                                    <Link to={`/capabilities/${capability.slug}`} className="flex-1 flex flex-col">
                                        {/* Content Header */}
                                        <div className="p-4 border-b border-neutral-800 flex items-center gap-3 bg-neutral-900 bg-[linear-gradient(45deg,transparent_25%,rgba(68,68,68,.2)_50%,transparent_75%,transparent_100%)] bg-[length:250%_250%] hover:bg-[position:100%_0] transition-all duration-1000">
                                            <div className="w-10 h-10 bg-brand-blue/20 border border-brand-blue/30 rounded-lg flex items-center justify-center shrink-0 shadow-[0_0_15px_rgba(124,58,237,0.15)] group-hover:shadow-[0_0_20px_rgba(124,58,237,0.35)] group-hover:scale-105 transition-all">
                                                {Icon && <Icon className="h-5 w-5 text-brand-blue" />}
                                            </div>
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <h3 className="text-lg font-bold text-gray-100 leading-tight group-hover:text-brand-blue transition-colors">
                                                        {capability.title}
                                                    </h3>
                                                    {capability.badge && (
                                                        <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-brand-blue/20 text-brand-blue border border-brand-blue/30">
                                                            {capability.badge}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                            <div className="ml-auto opacity-0 group-hover:opacity-100 transition-opacity transform translate-x-2 group-hover:translate-x-0">
                                                <ArrowRight className="text-brand-blue w-5 h-5" />
                                            </div>
                                        </div>

                                        {/* Infographic Image */}
                                        <div className="relative aspect-[16/9] bg-white dark:bg-slate-950 group-hover:bg-gray-50 dark:group-hover:bg-slate-900/50 transition-colors">
                                            <img
                                                src={capability.infographic}
                                                alt={`${capability.title} infographic`}
                                                className="w-full h-full object-contain p-3"
                                            />
                                        </div>

                                        {/* Description & Top Sub-capabilities */}
                                        <div className="p-5 space-y-3 border-t border-gray-100 dark:border-slate-800 flex-1">
                                            <p className="text-sm text-gray-600 dark:text-slate-400 leading-relaxed">
                                                {capability.description}
                                            </p>
                                            {topSubCaps.length > 0 && (
                                                <div className="flex flex-wrap gap-1.5 pt-1">
                                                    {topSubCaps.map((sub, i) => {
                                                        const label = typeof sub === 'object' ? (sub.text || sub.title) : sub;
                                                        return (
                                                            <span
                                                                key={i}
                                                                className="px-2.5 py-1 rounded-md text-xs font-medium bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                                                            >
                                                                {label}
                                                            </span>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>
                                    </Link>

                                    {/* Action Footer */}
                                    <div className="p-4 bg-gray-50 dark:bg-slate-800/50 border-t border-gray-100 dark:border-slate-800 flex gap-3">
                                        <Button asChild variant="outline" className="flex-1 border-slate-300 dark:border-slate-700 font-semibold">
                                            <Link to={`/capabilities/${capability.slug}`}>Explore Track</Link>
                                        </Button>
                                        <Button asChild className="flex-1 bg-brand-blue hover:bg-brand-blue/80 text-white font-semibold shadow-md">
                                            <Link to="/contact">Get Started</Link>
                                        </Button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </section>

            {/* Delivery Models */}
            <section className="py-16 px-4 sm:px-6 lg:px-8 bg-gray-50 dark:bg-slate-900/20">
                <div className="max-w-7xl mx-auto">
                    <div className="max-w-3xl mb-16">
                        <h2 className="text-4xl font-bold mb-4 text-gray-900 dark:text-white">
                            Flexible Delivery Models
                        </h2>
                        <p className="text-gray-600 dark:text-slate-400 text-lg">
                            Choose the engagement approach that best fits your needs and timeline
                        </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                        {deliveryModels.map((model, index) => {
                            const Icon = model.icon;
                            return (
                                <div
                                    key={index}
                                    className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-800 rounded-lg p-8"
                                >
                                    <div className="w-12 h-12 bg-brand-blue rounded flex items-center justify-center mb-6">
                                        {Icon && <Icon className="h-6 w-6 text-white" />}
                                    </div>
                                    <h3 className="text-2xl font-semibold text-gray-900 dark:text-white mb-3">
                                        {model.title}
                                    </h3>
                                    <p className="text-gray-600 dark:text-slate-400 mb-6">
                                        {model.description}
                                    </p>
                                    <ul className="space-y-2">
                                        {model.benefits.map((benefit, idx) => (
                                            <li key={idx} className="text-gray-700 dark:text-slate-300 text-sm flex items-center gap-2">
                                                <div className="w-1.5 h-1.5 bg-brand-blue rounded-full" />
                                                <span>{benefit}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </section>

            {/* CTA Section */}
            <section className="py-16 px-4 sm:px-6 lg:px-8 border-t border-gray-200 dark:border-slate-800">
                <div className="max-w-4xl mx-auto text-center">
                    <h2 className="text-4xl md:text-5xl font-bold mb-6 text-gray-900 dark:text-white">
                        Ready to get started?
                    </h2>
                    <p className="text-gray-600 dark:text-slate-400 text-lg mb-10 max-w-2xl mx-auto">
                        Let's discuss which capabilities and delivery model are the best fit for your project.
                    </p>
                    <div className="flex flex-col sm:flex-row gap-4 justify-center">
                        <Button
                            asChild
                            size="lg"
                            className="bg-brand-blue hover:bg-brand-blue/80 text-white font-bold px-8 py-6 text-base"
                        >
                            <Link to="/contact">
                                Schedule Consultation
                                <ArrowRight className="ml-2 h-4 w-4" />
                            </Link>
                        </Button>
                        <Button
                            asChild
                            variant="outline"
                            size="lg"
                            className="border-2 border-gray-300 dark:border-slate-700 text-gray-700 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800 px-8 py-6 text-base"
                        >
                            <Link to="/portfolio">View Portfolio</Link>
                        </Button>
                    </div>
                </div>
            </section>
            </div>
        </div>
    );
};

export default CapabilitiesPage;

