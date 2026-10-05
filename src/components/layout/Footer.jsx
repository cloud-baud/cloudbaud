import React from 'react';
import { Link } from 'react-router-dom';
import { Globe, ChevronDown, Linkedin, Github } from 'lucide-react';
import { useTheme } from 'next-themes';

const Footer = () => {
  const { resolvedTheme } = useTheme();
  const isLight = resolvedTheme === 'light';

  return (
    <footer 
      className={`w-full border-t px-4 sm:px-6 lg:px-8 py-3.5 font-sans text-xs transition-colors shrink-0 ${
        isLight 
          ? 'border-slate-200 bg-white/95 text-slate-600' 
          : 'border-[#222] bg-[#0a0a0a] text-[#86868b]'
      }`}
    >
      <div className="flex flex-col md:flex-row items-center justify-between gap-3 w-full">
        {/* Left: Brand Copyright & Essential Links */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className={`font-semibold tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
            CloudBaud
          </span>
          <span className="opacity-60">© 2026</span>
          <div className="flex items-center gap-3">
            <Link to="/privacy-policy" className="hover:underline opacity-80 hover:opacity-100 transition-opacity">Privacy</Link>
            <span className="opacity-30">•</span>
            <Link to="/terms-and-conditions" className="hover:underline opacity-80 hover:opacity-100 transition-opacity">Terms</Link>
            <span className="opacity-30">•</span>
            <Link to="/status" className="hover:underline opacity-80 hover:opacity-100 transition-opacity">Status</Link>
            <span className="opacity-30">•</span>
            <Link to="/docs" className="hover:underline opacity-80 hover:opacity-100 transition-opacity">Docs</Link>
            <span className="opacity-30">•</span>
            <Link to="/contact" className="hover:underline opacity-80 hover:opacity-100 transition-opacity">Contact</Link>
          </div>
        </div>

        {/* Center: System Status / Compliance indicator */}
        <div className="hidden lg:flex items-center gap-2 opacity-80 font-mono text-[11px]">
          <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></span>
          <span>Systems Operational</span>
          <span className="opacity-30">|</span>
          <span>Azure Databricks Verified</span>
        </div>

        {/* Right: Social Icons & Locale */}
        <div className="flex items-center gap-4">
          <a 
            href="https://linkedin.com/company/cloudbaud" 
            target="_blank" 
            rel="noreferrer" 
            className="hover:text-cyan-400 transition-colors"
            title="LinkedIn"
          >
            <Linkedin className="w-3.5 h-3.5" />
          </a>
          <a 
            href="https://github.com" 
            target="_blank" 
            rel="noreferrer" 
            className="hover:text-cyan-400 transition-colors"
            title="GitHub"
          >
            <Github className="w-3.5 h-3.5" />
          </a>
          <div className="flex items-center space-x-1 cursor-pointer opacity-80 hover:opacity-100">
            <Globe className="w-3 h-3" />
            <span className="font-medium text-[11px]">US</span>
            <ChevronDown className="w-3 h-3 opacity-60" />
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
