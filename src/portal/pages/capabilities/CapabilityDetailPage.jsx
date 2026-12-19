import React from 'react';
import { useParams, useSearchParams, Link, Navigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle, ArrowRight, Layers, TrendingUp, Briefcase, Code2 } from 'lucide-react';
import { Button } from '@/shared/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/tabs";
import SEO from '@/components/common/SEO';
import { technicalCapabilities } from '@/workspace/data/capabilities';
import { portfolioProjects } from '@/workspace/data/portfolio';
import PlatformDashboard from '@/components/home/PlatformDashboard';

const CapabilityDetailPage = ({ embedded = false, slugOverride = null, subSlugOverride = null, basePath = '' } = {}) => {
    const { slug: routeSlug, subSlug: routeSubSlug } = useParams();
    const [searchParams] = useSearchParams();
    const slug = slugOverride || routeSlug;
    const activeSubSlug = subSlugOverride || routeSubSlug || null;
    const activeView = String(searchParams.get('view') || 'all').toLowerCase();
    const capability = technicalCapabilities.find(cap => cap.slug === slug);

    if (!capability) {
        return <Navigate to={basePath || '/capabilities'} replace />;
    }

    const subCap = activeSubSlug
        ? capability.capabilities?.find((item) => typeof item === 'object' && item.slug === activeSubSlug) || null
        : null;

    if (subCap) {
        const SubIcon = capability.icon;
        const scheduleHref = basePath ? `${basePath}?tab=schedule` : '/contact';
        const showAll = !activeView || activeView === 'all' || activeView === 'overview';
        const showFeatures = showAll;
        const showArchitecture = showAll || activeView === 'architecture';
        const showOutcomes = showAll || activeView === 'outcomes';
        const showCaseStudy = showAll || activeView === 'cases';

        return (
            <div className={`${embedded ? 'w-full p-6' : 'min-h-screen py-16 px-4 sm:px-6 lg:px-8'} bg-background text-foreground`}>
                <div className="max-w-5xl mx-auto space-y-6">
                    {/* Header */}
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                        <div className="space-y-1.5">
                            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-brand-blue">
                                <SubIcon className="w-3.5 h-3.5" />
                                <span>{capability.title}</span>
                            </div>
                            <h1 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white">
                                {subCap.title || subCap.text}
                            </h1>
                            <p className="text-sm text-gray-600 dark:text-slate-400 max-w-3xl leading-relaxed">
                                {subCap.description}
                            </p>
                            {Array.isArray(subCap.stack) && subCap.stack.length > 0 && (
                                <div className="flex flex-wrap gap-1.5 pt-1">
                                    {subCap.stack.map((tech) => (
                                        <span
                                            key={tech}
                                            className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                                        >
                                            {tech}
                                        </span>
                                    ))}
                                </div>
                            )}
                        </div>
                        <Button asChild size="sm" className="bg-blue-600 dark:bg-brand-blue hover:bg-blue-700 dark:hover:bg-brand-blue/80 text-white dark:text-slate-950 font-semibold shrink-0">
                            <Link to={scheduleHref}>
                                Schedule Deep Dive
                                <ArrowRight className="ml-1.5 w-3.5 h-3.5" />
                            </Link>
                        </Button>
                    </div>

                    {/* Key Capabilities / Features */}
                    {showFeatures && Array.isArray(subCap.features) && subCap.features.length > 0 && (
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            {subCap.features.map((feat, idx) => (
                                <div
                                    key={idx}
                                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 space-y-1.5"
                                >
                                    <div className="flex items-center gap-2 text-sm font-bold text-gray-900 dark:text-white">
                                        <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
                                        <span>{feat.title}</span>
                                    </div>
                                    <p className="text-xs text-gray-600 dark:text-slate-400 leading-relaxed">
                                        {feat.description}
                                    </p>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* Architecture Blueprint + Reference Snippet */}
                    {showArchitecture && subCap.architecture && (
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 p-5 space-y-4">
                            <div className="flex items-center gap-2 text-sm font-bold text-gray-900 dark:text-white">
                                <Layers className="w-4 h-4 text-blue-600 dark:text-brand-blue" />
                                <span>Reference Architecture</span>
                            </div>
                            <p className="text-xs text-gray-600 dark:text-slate-400">{subCap.architecture.summary}</p>
                            {Array.isArray(subCap.architecture.stages) && (
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                    {subCap.architecture.stages.map((st, idx) => (
                                        <div
                                            key={idx}
                                            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5 space-y-1"
                                        >
                                            <div className="text-xs font-semibold text-blue-600 dark:text-brand-blue">
                                                {idx + 1}. {st.step}
                                            </div>
                                            <p className="text-xs text-gray-600 dark:text-slate-400 leading-relaxed">
                                                {st.detail}
                                            </p>
                                        </div>
                                    ))}
                                </div>
                            )}
                            {subCap.architecture.snippet && (
                                <div className="rounded-lg border border-slate-800 bg-[#0d1117] p-4 font-mono text-xs text-slate-200 overflow-x-auto">
                                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400 border-b border-slate-800 pb-2 mb-2.5">
                                        <Code2 className="w-3.5 h-3.5 text-violet-400" />
                                        <span>{subCap.architecture.snippetTitle || 'implementation.sql'}</span>
                                    </div>
                                    <pre className="whitespace-pre leading-relaxed text-emerald-300">{subCap.architecture.snippet}</pre>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Production Metrics & Outcomes */}
                    {showOutcomes && Array.isArray(subCap.outcomes) && subCap.outcomes.length > 0 && (
                        <div className="space-y-3">
                            <div className="flex items-center gap-2 text-sm font-bold text-gray-900 dark:text-white">
                                <TrendingUp className="w-4 h-4 text-emerald-500" />
                                <span>Production Metrics &amp; Outcomes</span>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                {subCap.outcomes.map((o, idx) => (
                                    <div
                                        key={idx}
                                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 space-y-1"
                                    >
                                        <div className="text-2xl font-bold text-blue-600 dark:text-brand-blue">{o.metric}</div>
                                        <p className="text-xs text-gray-600 dark:text-slate-400 leading-relaxed">{o.label}</p>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Enterprise Case Study */}
                    {showCaseStudy && subCap.caseStudy && (
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 p-5 space-y-3">
                            <div className="flex items-center gap-2 text-sm font-bold text-gray-900 dark:text-white">
                                <Briefcase className="w-4 h-4 text-violet-400" />
                                <span>Case Study: {subCap.caseStudy.title}</span>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                                <div className="rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3.5 space-y-1">
                                    <div className="font-semibold text-amber-500">Challenge</div>
                                    <p className="text-gray-600 dark:text-slate-400 leading-relaxed">{subCap.caseStudy.challenge}</p>
                                </div>
                                <div className="rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3.5 space-y-1">
                                    <div className="font-semibold text-blue-500 dark:text-brand-blue">Solution</div>
                                    <p className="text-gray-600 dark:text-slate-400 leading-relaxed">{subCap.caseStudy.solution}</p>
                                </div>
                                <div className="rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3.5 space-y-1">
                                    <div className="font-semibold text-emerald-500">Result</div>
                                    <p className="text-gray-600 dark:text-slate-400 leading-relaxed">{subCap.caseStudy.result}</p>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        );
    }

    const Icon = capability.icon;

    // Helper to filter projects
    const getProjects = (tags, categories = []) => {
        return portfolioProjects.filter(p => {
            const matchesTag = tags.some(t => (p.tags || []).some(pt => pt.toLowerCase().includes(t.toLowerCase())));
            const matchesCat = categories.some(c =>
                Array.isArray(p.categories) ? p.categories.includes(c) : p.category === c
            );
            return matchesTag || matchesCat;
        }).slice(0, 2); // Limit to 2 for preview
    };

    // Card Component
    const ProjectCard = ({ project }) => (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 flex flex-col h-full shadow-sm hover:shadow-md transition-shadow">
            <div className="flex justify-between items-start mb-4">
                <div>
                    <span className="text-xs font-bold text-brand-blue mb-1 block">
                        {project.category || (Array.isArray(project.categories) ? project.categories[0] : project.industry)}
                    </span>
                    <h4 className="text-lg font-bold text-slate-900 dark:text-white leading-tight">
                        {project.title}
                    </h4>
                </div>
                {project.year && (
                    <span className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 text-xs px-2 py-1 rounded font-mono">
                        {project.year}
                    </span>
                )}
            </div>
            <p className="text-slate-600 dark:text-slate-400 text-sm mb-4 line-clamp-3 flex-grow">
                {project.description}
            </p>
            <div className="border-t border-slate-100 dark:border-slate-800 pt-4 mt-auto">
                <div className="flex flex-wrap gap-2 mb-4">
                    {project.results.slice(0, 2).map((r, i) => (
                        <div key={i} className="flex items-center text-xs text-green-600 dark:text-green-400 font-medium">
                            <CheckCircle className="w-3 h-3 mr-1" />
                            {r}
                        </div>
                    ))}
                </div>
                <Link to="/portfolio" className="text-sm font-bold text-blue-600 dark:text-brand-blue hover:underline">
                    View Case Study →
                </Link>
            </div>
        </div>
    );

    const isAppDev = slug === 'app-development' || slug === 'custom-applications';

    // App Dev Data Preparation (Web & Full-Stack, Mobile, Cloud & APIs)
    let webCaps = [], mobileCaps = [], cloudApiCaps = [];
    if (isAppDev) {
        const allAppCaps = capability.capabilities || [];
        const mobileSlugSet = new Set([
            'react-native-pwa',
            'offline-sync-mobile',
            'maui',
            'android',
            'ios',
            'ios-development',
            'android-development',
            'cross-platform-mobile',
            'mobile-cicd',
        ]);
        const cloudApiSlugSet = new Set([
            'microservices-architecture',
            'api-development',
            'node-python-fastapi',
            'dotnet-enterprise-apis',
            'edge-functions-webhooks',
            'hub-spoke-tenancy',
            'rbac-sso-auth',
            'saas-provisioning',
            'api-event-integration',
            'erp-crm-integration',
            'email-dns-automation',
        ]);
        const rawMobile = technicalCapabilities.find(c => c.slug === 'mobile-development')?.capabilities || [];
        const mobileFromCaps = allAppCaps.filter(item => typeof item === 'object' && mobileSlugSet.has(item.slug));
        const seenMobile = new Set();
        mobileCaps = [...mobileFromCaps, ...rawMobile].filter(item => {
            const k = typeof item === 'object' ? item.slug : item;
            if (!k || seenMobile.has(k)) return false;
            seenMobile.add(k);
            return true;
        });

        cloudApiCaps = allAppCaps.filter(item => typeof item === 'object' && cloudApiSlugSet.has(item.slug));
        if (!cloudApiCaps.length) {
            cloudApiCaps = [
                ...(technicalCapabilities.find(c => c.slug === 'cloud-solutions')?.capabilities || []),
                ...(technicalCapabilities.find(c => c.slug === 'microsoft-platform')?.capabilities || []),
            ];
        }

        webCaps = allAppCaps.filter(item => {
            const k = typeof item === 'object' ? item.slug : item;
            return !mobileSlugSet.has(k) && !cloudApiSlugSet.has(k);
        });
    }

    return (
        <div className="min-h-screen bg-background text-foreground transition-colors duration-300">
            <SEO
                title={`${capability.title} - CloudBaud Capabilities`}
                description={capability.description}
                canonical={`/capabilities/${slug}`}
            />

            {/* Breadcrumb / Back Navigation */}
            <div className="bg-slate-50 dark:bg-slate-900/30 border-b border-gray-200 dark:border-slate-800 py-4 px-4 sm:px-6 lg:px-8">
                <div className="max-w-7xl mx-auto">
                    <Link
                        to="/capabilities"
                        className="inline-flex items-center text-sm font-medium text-gray-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-brand-blue transition-colors"
                    >
                        <ArrowLeft className="w-4 h-4 mr-2" />
                        Back to Capabilities
                    </Link>
                </div>
            </div>

            {/* Hero Section */}
            <section className="py-12 px-4 sm:px-6 lg:px-8">
                <div className="max-w-7xl mx-auto">
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
                        {/* Text Content */}
                        <div>
                            <div className="w-16 h-16 bg-blue-600 dark:bg-brand-blue rounded-2xl flex items-center justify-center mb-8 shadow-xl shadow-blue-600/20 dark:shadow-brand-blue/20">
                                {Icon && <Icon className="h-8 w-8 text-white" />}
                            </div>
                            <h1 className="text-4xl md:text-5xl font-bold text-gray-900 dark:text-white mb-6 leading-tight">
                                {capability.title}
                            </h1>
                            {isAppDev && (
                                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-brand-blue/10 border border-brand-blue/25 text-brand-blue text-xs font-semibold mb-4">
                                    Includes Web &amp; Mobile
                                </div>
                            )}
                            <p className="text-xl text-gray-600 dark:text-slate-400 mb-8 leading-relaxed">
                                {capability.description}
                            </p>

                            {/* Standard Competencies List (Visible ONLY for non-App Dev pages) */}
                            {!isAppDev && (
                                <div className="space-y-4 mb-10">
                                    <h3 className="text-sm font-bold text-blue-600 dark:text-brand-blue mb-4">
                                        Key Competencies
                                    </h3>
                                    {capability.capabilities.slice(0, 6).map((item, idx) => {
                                        const isLink = typeof item === 'object' && item.slug;
                                        const text = isLink ? item.text : item;

                                        return (
                                            <div key={idx} className="flex items-start">
                                                <CheckCircle className="w-6 h-6 text-green-500 mr-3 shrink-0" />
                                                {isLink ? (
                                                    <Link
                                                        to={`${basePath}/capabilities/${slug}/${item.slug}`}
                                                        className="text-lg text-blue-600 dark:text-brand-blue font-medium hover:underline hover:text-blue-700 dark:hover:text-brand-aqua"
                                                    >
                                                        {text}
                                                    </Link>
                                                ) : (
                                                    <span className="text-lg text-gray-700 dark:text-slate-300 font-medium">{text}</span>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}

                            <div className="flex flex-col sm:flex-row gap-4">
                                <Button asChild size="lg" className="bg-blue-600 dark:bg-brand-blue hover:bg-blue-700 dark:hover:bg-brand-blue/80 text-white font-bold py-6 px-8 rounded-xl shadow-lg shadow-blue-600/20 dark:shadow-brand-blue/20">
                                    <Link to="/contact">
                                        Start a Project
                                        <ArrowRight className="ml-2 w-5 h-5" />
                                    </Link>
                                </Button>
                                <Button asChild variant="outline" size="lg" className="border-2 py-6 px-8 rounded-xl font-bold text-gray-700 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-800 dark:border-slate-700">
                                    <Link to="/portfolio">View Case Studies</Link>
                                </Button>
                            </div>
                        </div>

                        {/* Visual Content - Single Image for both layouts */}
                        <div className="relative">
                            <div className="relative bg-slate-50 dark:bg-slate-900 border border-gray-100 dark:border-slate-800 rounded-3xl p-8 shadow-2xl">
                                <img
                                    src={capability.infographic || '/infographic-custom-apps.png'}
                                    alt={`${capability.title} Visualization`}
                                    className="w-full h-auto object-contain transform hover:scale-105 transition-transform duration-500"
                                />
                            </div>
                            <div className="absolute -z-10 top-10 -right-10 w-72 h-72 bg-blue-100 rounded-full blur-3xl opacity-50"></div>
                            <div className="absolute -z-10 -bottom-10 -left-10 w-72 h-72 bg-brand-blue rounded-full blur-3xl opacity-50"></div>
                        </div>
                    </div>
                </div>
            </section>

            {/* Content Section: Tabs (App Dev) or Grid (Standard) */}
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-12">
                {isAppDev ? (
                    <Tabs defaultValue="web" className="w-full">
                        <TabsList className="grid w-full grid-cols-3 mb-8 h-auto p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                            <TabsTrigger value="web" className="py-3 text-sm md:text-base font-bold data-[state=active]:bg-white dark:data-[state=active]:bg-slate-700 data-[state=active]:text-brand-blue shadow-sm rounded-lg transition-all">
                                Web &amp; Full-Stack
                            </TabsTrigger>
                            <TabsTrigger value="mobile" className="py-3 text-sm md:text-base font-bold data-[state=active]:bg-white dark:data-[state=active]:bg-slate-700 data-[state=active]:text-brand-blue shadow-sm rounded-lg transition-all">
                                Mobile (iOS, Android &amp; Cross-Platform)
                            </TabsTrigger>
                            <TabsTrigger value="cloud-apis" className="py-3 text-sm md:text-base font-bold data-[state=active]:bg-white dark:data-[state=active]:bg-slate-700 data-[state=active]:text-brand-blue shadow-sm rounded-lg transition-all">
                                Cloud &amp; APIs
                            </TabsTrigger>
                        </TabsList>

                        <TabsContent value="web" className="space-y-8 animate-in fade-in slide-in-from-bottom-2 duration-500">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                {webCaps.map((item, idx) => {
                                    const isLink = typeof item === 'object' && item.slug;
                                    const text = isLink ? item.text || item.title : item;
                                    const desc = isLink ? item.description : null;
                                    return (
                                        <div key={idx} className="bg-slate-50 dark:bg-slate-900/50 p-6 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-brand-blue/50 transition-colors">
                                            <div className="flex items-start gap-3">
                                                <CheckCircle className="w-5 h-5 text-brand-blue mt-1 shrink-0" />
                                                <div>
                                                    {isLink ? (
                                                        <Link to={`${basePath}/capabilities/${slug}/${item.slug}`} className="font-bold text-lg text-slate-900 dark:text-white hover:text-brand-blue transition-colors">
                                                            {text}
                                                        </Link>
                                                    ) : (
                                                        <h3 className="font-bold text-lg text-slate-900 dark:text-white">{text}</h3>
                                                    )}
                                                    {desc && <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">{desc}</p>}
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                            {/* Web & Full-Stack Success Stories */}
                            <div className="mt-10 border-t border-slate-200 dark:border-slate-800 pt-8">
                                <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-6">Success Stories: Web &amp; Full-Stack</h3>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    {getProjects(['React', 'Web', 'API', 'Power BI'], ['App Development', 'App Innovation']).map(p => (
                                        <ProjectCard key={p.id} project={p} />
                                    ))}
                                </div>
                            </div>
                        </TabsContent>

                        <TabsContent value="mobile" className="space-y-8 animate-in fade-in slide-in-from-bottom-2 duration-500">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                {mobileCaps.map((item, idx) => {
                                    const isLink = typeof item === 'object' && item.slug;
                                    const text = isLink ? item.text || item.title : item;
                                    const desc = isLink ? item.description : null;
                                    const targetSubSlug = isLink && capability.capabilities?.some(c => typeof c === 'object' && c.slug === item.slug)
                                        ? `/capabilities/${slug}/${item.slug}`
                                        : `/capabilities/mobile-development/${item.slug}`;
                                    return (
                                        <div key={idx} className="bg-slate-50 dark:bg-slate-900/50 p-6 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-brand-blue/50 transition-colors">
                                            <div className="flex items-start gap-3">
                                                <CheckCircle className="w-5 h-5 text-emerald-500 mt-1 shrink-0" />
                                                <div>
                                                    {isLink ? (
                                                        <Link to={`${basePath}${targetSubSlug}`} className="font-bold text-lg text-slate-900 dark:text-white hover:text-brand-blue transition-colors">
                                                            {text}
                                                        </Link>
                                                    ) : (
                                                        <h3 className="font-bold text-lg text-slate-900 dark:text-white">{text}</h3>
                                                    )}
                                                    {desc && <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">{desc}</p>}
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                            {/* Mobile Success Stories */}
                            <div className="mt-10 border-t border-slate-200 dark:border-slate-800 pt-8">
                                <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-6">Success Stories: Mobile &amp; Cross-Platform</h3>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    {getProjects(['Mobile', 'Android', 'iOS', 'React', 'Redis'], ['App Development', 'Mobile Development', 'App Innovation']).map(p => (
                                        <ProjectCard key={p.id} project={p} />
                                    ))}
                                </div>
                            </div>
                        </TabsContent>

                        <TabsContent value="cloud-apis" className="space-y-8 animate-in fade-in slide-in-from-bottom-2 duration-500">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                {cloudApiCaps.map((item, idx) => {
                                    const isLink = typeof item === 'object' && item.slug;
                                    const text = isLink ? item.text || item.title : item;
                                    const desc = isLink ? item.description : null;
                                    return (
                                        <div key={idx} className="bg-slate-50 dark:bg-slate-900/50 p-6 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-brand-blue/50 transition-colors">
                                            <div className="flex items-start gap-3">
                                                <CheckCircle className="w-5 h-5 text-brand-aqua mt-1 shrink-0" />
                                                <div>
                                                    {isLink ? (
                                                        <Link to={`${basePath}/capabilities/${slug}/${item.slug}`} className="font-bold text-lg text-slate-900 dark:text-white hover:text-brand-blue transition-colors">
                                                            {text}
                                                        </Link>
                                                    ) : (
                                                        <h3 className="font-bold text-lg text-slate-900 dark:text-white">{text}</h3>
                                                    )}
                                                    {desc && <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">{desc}</p>}
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                            {/* Cloud & APIs Success Stories */}
                            <div className="mt-10 border-t border-slate-200 dark:border-slate-800 pt-8">
                                <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-6">Success Stories: Cloud &amp; APIs</h3>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    {getProjects(['API', 'FastAPI', 'Cosmos DB', 'Azure'], ['App Development', 'App Innovation']).map(p => (
                                        <ProjectCard key={p.id} project={p} />
                                    ))}
                                </div>
                            </div>
                        </TabsContent>
                    </Tabs>
                ) : (
                    /* Standard Layout Success Stories */
                    <div className="space-y-16">
                        {(slug === 'platforms-engineering' || slug === 'devops-infrastructure') && (
                            <div className="mt-12 border-t border-gray-100 dark:border-slate-800 pt-12">
                                <div className="text-center mb-10">
                                    <h2 className="text-3xl font-bold text-foreground mb-4">Operational Visibility & Insights</h2>
                                    <p className="text-slate-400 max-w-2xl mx-auto">
                                        Advanced platform analytics providing stakeholders with real-time transparency into cluster health, cost optimization, and governance posture.
                                    </p>
                                </div>
                                <PlatformDashboard />
                            </div>
                        )}

                        <div className="mt-8 border-t border-gray-100 dark:border-slate-800 pt-16">
                            <h2 className="text-3xl font-bold text-gray-900 dark:text-white mb-10 text-center">
                                Proven Results in {capability.title}
                            </h2>
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 gap-8 max-w-5xl mx-auto">
                                {getProjects(
                                    [capability.title, ...(capability.tags || [])],
                                    [
                                        capability.title,
                                        slug === 'data-engineering' ? 'Data & Analytics' :
                                        slug === 'platforms-engineering' ? 'Cloud Platform' :
                                        slug === 'cybersecurity' ? 'Security & Compliance' :
                                        slug === 'ai-engineering' ? 'AI & Engineering' :
                                        'Architecture'
                                    ]
                                ).map(p => (
                                    <ProjectCard key={p.id} project={p} />
                                ))}
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* CTA Section */}
            <section className="py-16 px-4 sm:px-6 lg:px-8 bg-slate-50 dark:bg-slate-950 text-gray-900 dark:text-white mt-12 border-t border-gray-200 dark:border-slate-800">
                <div className="max-w-4xl mx-auto text-center">
                    <h2 className="text-3xl md:text-4xl font-bold mb-6">
                        Ready to leverage our {capability.title} expertise?
                    </h2>
                    <p className="text-xl text-gray-600 dark:text-slate-300 mb-10 max-w-2xl mx-auto">
                        Let's discuss how our engineering team can help you build scalable, mission-critical solutions.
                    </p>
                    <Button
                        asChild
                        size="lg"
                        className="bg-brand-blue hover:bg-brand-blue/90 text-white px-10 py-7 text-xl rounded-lg font-bold"
                    >
                        <Link to="/contact">
                            Get in Touch
                            <ArrowRight className="ml-2 h-6 w-6" />
                        </Link>
                    </Button>
                </div>
            </section>
        </div>
    );
};

export default CapabilityDetailPage;

