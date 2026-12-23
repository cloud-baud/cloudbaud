import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { PortalFooter, PORTAL_FOOTER_HUB_POLICY_TYPE } from 'synolic.core/blueprints';
import { supabaseHub } from '@/shared/lib/supabase';

const CLOUDBAUD_PORTAL_FOOTER_SPEC = {
  variant: 'columns',
  brand: {
    name: 'CloudBaud',
    tagline:
      'Enterprise AI, cloud platforms, and data engineering architecture delivered with production rigor.',
    copyrightYear: 2026,
    copyrightText: 'All rights reserved.',
  },
  columns: [
    {
      heading: 'Platform & Solutions',
      links: [
        { label: 'Capabilities', href: '/capabilities' },
        { label: 'AI Engineering', href: '/ai-engineering' },
        { label: 'Industries', href: '/industries' },
        { label: 'Services', href: '/services' },
        { label: 'Portfolio', href: '/portfolio' },
      ],
    },
    {
      heading: 'Company & Resources',
      links: [
        { label: 'About', href: '/about' },
        { label: 'Docs', href: '/docs' },
        { label: 'Blog', href: '/blog' },
        { label: 'System Status', href: '/status' },
        { label: 'Contact', href: '/contact' },
      ],
    },
  ],
  compactLinks: [
    { label: 'Privacy', href: '/privacy-policy' },
    { label: 'Terms', href: '/terms-and-conditions' },
    { label: 'Status', href: '/status' },
    { label: 'Docs', href: '/docs' },
    { label: 'Contact', href: '/contact' },
  ],
  legalLinks: [
    { label: 'Privacy Policy', href: '/privacy-policy' },
    { label: 'Terms & Conditions', href: '/terms-and-conditions' },
    { label: 'Site Map', href: '/site-map' },
  ],
  statusBadge: {
    label: 'Systems Operational',
    secondaryLabel: 'Azure Databricks Verified',
    tone: 'accent',
  },
  socialLinks: [
    { platform: 'linkedin', href: 'https://linkedin.com/company/cloudbaud', label: 'LinkedIn' },
    { platform: 'github', href: 'https://github.com', label: 'GitHub' },
  ],
  localeLabel: 'US',
};

const Footer = () => {
  const { pathname } = useLocation();
  const fullFooterRef = useRef(null);
  const [showThinFooter, setShowThinFooter] = useState(false);

  const loadSpec = useCallback(async () => {
    try {
      const { data, error } = await supabaseHub
        .schema('udm')
        .from('policies')
        .select('rule')
        .eq('policy_type', PORTAL_FOOTER_HUB_POLICY_TYPE)
        .eq('is_active', true)
        .maybeSingle();
      if (error || !data) return null;
      return data;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    const el = fullFooterRef.current;
    if (!el || typeof window === 'undefined') return undefined;

    let fullInView = false;

    const syncVisibility = () => {
      const doc = document.documentElement;
      const isScrollable = doc.scrollHeight > window.innerHeight + 8;
      setShowThinFooter(isScrollable && !fullInView);
    };

    const observer =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            ([entry]) => {
              fullInView = Boolean(entry?.isIntersecting);
              syncVisibility();
            },
            { threshold: 0.05 }
          )
        : null;

    if (observer) {
      observer.observe(el);
    }

    const onScrollOrResize = () => {
      if (!observer) {
        const rect = el.getBoundingClientRect();
        fullInView = rect.top < window.innerHeight - 16;
      }
      syncVisibility();
    };

    onScrollOrResize();
    window.addEventListener('scroll', onScrollOrResize, { passive: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });

    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [pathname]);

  const renderLink = useCallback((link, children, className) => {
    const href = String(link?.href || '');
    const isInternal = href.startsWith('/') && !href.startsWith('//');
    if (isInternal) {
      return (
        <Link to={href} className={className}>
          {children}
        </Link>
      );
    }
    return (
      <a
        href={href}
        target={/^https?:\/\//i.test(href) ? '_blank' : undefined}
        rel={/^https?:\/\//i.test(href) ? 'noreferrer' : undefined}
        className={className}
      >
        {children}
      </a>
    );
  }, []);

  return (
    <>
      {/* Thin sticky footer visible while vertical scrolling is active and before reaching the bottom */}
      <div
        className={`fixed left-0 right-0 z-30 transition-all duration-200 ${
          showThinFooter
            ? 'translate-y-0 opacity-100 pointer-events-auto'
            : 'translate-y-full opacity-0 pointer-events-none'
        }`}
        style={{ bottom: 'var(--mobile-bottom-bar-height, 0px)' }}
        aria-hidden={!showThinFooter}
      >
        <PortalFooter
          spec={CLOUDBAUD_PORTAL_FOOTER_SPEC}
          variant="compact"
          loadSpec={loadSpec}
          renderLink={renderLink}
          className="backdrop-blur-sm bg-brand-surface/95 shadow-sm"
        />
      </div>

      {/* Full high footer shown when scrolled to the bottom (or on short non-scrolling pages) */}
      <div ref={fullFooterRef} className="w-full shrink-0">
        <PortalFooter
          spec={CLOUDBAUD_PORTAL_FOOTER_SPEC}
          variant="columns"
          loadSpec={loadSpec}
          renderLink={renderLink}
        />
      </div>
    </>
  );
};

export default Footer;
