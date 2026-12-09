import React, { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { PortalFooter, PORTAL_FOOTER_HUB_POLICY_TYPE } from 'synolic.core/blueprints';
import { supabaseHub } from '@/shared/lib/supabase';

const CLOUDBAUD_PORTAL_FOOTER_SPEC = {
  variant: 'compact',
  brand: {
    name: 'CloudBaud',
    copyrightYear: 2026,
  },
  compactLinks: [
    { label: 'Privacy', href: '/privacy-policy' },
    { label: 'Terms', href: '/terms-and-conditions' },
    { label: 'Status', href: '/status' },
    { label: 'Docs', href: '/docs' },
    { label: 'Contact', href: '/contact' },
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
    <PortalFooter
      spec={CLOUDBAUD_PORTAL_FOOTER_SPEC}
      loadSpec={loadSpec}
      renderLink={renderLink}
    />
  );
};

export default Footer;
