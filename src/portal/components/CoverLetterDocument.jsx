import React from 'react';

export default function CoverLetterDocument({
  profile,
  role,
  dateLabel,
  roleReLine,
  salutationName,
  paragraphs = [],
  workspaceUrl = '',
  showWorkspaceCta = false,
  compact = false,
  activeSection = null,
  onSelectLinkedIn,
  onSelectGitHub,
}) {
  const p = profile || {};
  const sidebarColor = p.sidebar_color || '#381850';
  const sidebarAccent = p.sidebar_accent_color || '#6b2d8b';
  const fullName = p.full_name || p.name || '';
  const headlineTitle = p.headline_title || '';
  const safeJdFont = String(role?.jobDescriptionFontFamily || '').replace(/[^a-zA-Z0-9 -]/g, '').trim();
  const docFontFamily = safeJdFont ? `'${safeJdFont}', Arial, sans-serif` : undefined;

  return (
    <div
      className={`rounded-xl overflow-hidden shadow-2xl border border-white/10 flex flex-col sm:flex-row ${
        compact ? '' : 'sm:min-h-[820px]'
      }`}
      style={{ backgroundColor: sidebarColor, ...(docFontFamily ? { fontFamily: docFontFamily } : {}) }}
    >
      {/* Left Sidebar (strictly hydrated from Supabase candidate_profile) */}
      <aside
        className={`${compact ? 'sm:w-[225px] px-5 py-7' : 'sm:w-[235px] px-6 py-8'} shrink-0 text-white flex flex-col`}
        style={{ backgroundColor: sidebarColor, ...(docFontFamily ? { fontFamily: docFontFamily } : {}) }}
      >
        <div
          className={`rounded-xl transition-all ${
            activeSection === 'picture' ? 'ring-2 ring-violet-400/70 bg-white/[0.04] p-2 -mx-2 mb-3' : ''
          }`}
        >
          {p.avatar_url && (
            <div
              className={`${compact ? 'w-32 h-32 p-1' : 'w-36 h-36 p-1.5'} mx-auto mb-4 rounded-full shadow-xl`}
              style={{ backgroundColor: sidebarAccent }}
            >
              <img
                src={p.avatar_url}
                alt={fullName}
                className="w-full h-full rounded-full object-cover object-top border-2"
                style={{ borderColor: sidebarColor }}
              />
            </div>
          )}

          {(fullName || headlineTitle) && (
            <div className={`text-center ${activeSection === 'picture' ? 'mb-1' : compact ? 'mb-5' : 'mb-6'}`}>
              {fullName && (
                <div
                  className={`${compact ? 'text-[17px]' : 'text-xl'} font-extrabold tracking-wider text-white leading-tight uppercase`}
                >
                  {fullName}
                </div>
              )}
              {headlineTitle && (
                <div
                  className={`${compact ? 'text-[9.5px]' : 'text-[10px]'} font-semibold tracking-[0.18em] text-[#d8c4e8] mt-1.5 uppercase`}
                >
                  {headlineTitle}
                </div>
              )}
            </div>
          )}
        </div>

        <div
          className={`rounded-xl transition-all ${
            activeSection === 'contacts' ? 'ring-2 ring-violet-400/70 bg-white/[0.04] p-2.5 -mx-2.5' : ''
          }`}
        >
          <div
            className={`${compact ? 'text-[9.5px] pb-1.5 mb-3' : 'text-[10px] pb-2 mb-3.5'} font-extrabold tracking-wider uppercase text-white border-b border-white/20`}
          >
            CONTACT DETAILS
          </div>

          <div className={`${compact ? 'space-y-2.5 text-[11px]' : 'space-y-3 text-[11.5px]'} leading-snug text-[#e9dff2]`}>
          {(p.address_line1 || p.address_line2) && (
            <div>
              <div className="font-bold text-white text-[9.5px] tracking-wide">ADDRESS:</div>
              {p.address_line1 && <div>{p.address_line1}</div>}
              {p.address_line2 && <div>{p.address_line2}</div>}
            </div>
          )}

          {p.phone_display && (
            <div>
              <div className="font-bold text-white text-[9.5px] tracking-wide">
                {p.phone_label || 'PHONE'}:
              </div>
              <a href={p.phone_href || `tel:${p.phone_display}`} className="hover:underline">
                {p.phone_display}
              </a>
            </div>
          )}

          {p.email && (
            <div>
              <span className="font-bold text-white text-[9.5px]">EMAIL: </span>
              <a href={`mailto:${p.email}`} className="underline">
                {p.email}
              </a>
            </div>
          )}

          {(p.linkedin_handle || p.linkedin_url) && (
            <div>
              <span className="font-bold text-white text-[9.5px]">LINKEDIN: </span>
              {typeof onSelectLinkedIn === 'function' ? (
                <button type="button" onClick={onSelectLinkedIn} className="underline cursor-pointer">
                  {p.linkedin_handle || p.linkedin_url}
                </button>
              ) : (
                <a href={p.linkedin_url || '#'} target="_blank" rel="noreferrer" className="underline">
                  {p.linkedin_handle || p.linkedin_url}
                </a>
              )}
            </div>
          )}

          {(p.website_label || p.website_url) && (
            <div>
              <span className="font-bold text-white text-[9.5px]">WEBSITE: </span>
              <a href={p.website_url || '#'} target="_blank" rel="noreferrer" className="underline">
                {p.website_label || p.website_url}
              </a>
            </div>
          )}

          {(p.github_handle || p.github_url) && (
            <div>
              <span className="font-bold text-white text-[9.5px]">GITHUB: </span>
              {typeof onSelectGitHub === 'function' ? (
                <button type="button" onClick={onSelectGitHub} className="underline cursor-pointer">
                  {p.github_handle || p.github_url}
                </button>
              ) : (
                <a href={p.github_url || '#'} target="_blank" rel="noreferrer" className="underline">
                  {p.github_handle || p.github_url}
                </a>
              )}
            </div>
          )}

          {p.citizenship && (
            <div>
              <span className="font-bold text-white text-[9.5px]">CITIZENSHIP: </span>
              <span>{p.citizenship}</span>
            </div>
          )}
          </div>
        </div>
      </aside>

      {/* Right White Rounded Letter Sheet */}
      <div className={`flex-1 ${compact ? 'sm:pt-4' : 'sm:pt-5'} flex flex-col`} style={{ backgroundColor: sidebarColor }}>
        <div
          className={`flex-1 bg-white ${
            compact
              ? 'sm:rounded-tl-[34px] px-5 sm:px-8 py-6 sm:py-7 text-[13px] leading-relaxed'
              : 'sm:rounded-tl-[40px] px-5 sm:px-10 py-6 sm:py-9 text-[13.5px] leading-[1.7]'
          } text-[#4b5563] flex flex-col transition-all ${
            activeSection === 'body' ? 'ring-2 ring-inset ring-violet-400/50' : ''
          }`}
        >
          <div className="text-[#6b7280] text-[12px] mb-1.5">{dateLabel}</div>
          {roleReLine && (
            <div
              className="text-[11px] font-bold uppercase tracking-wider mb-5"
              style={{ color: sidebarColor }}
            >
              Re: {roleReLine}
            </div>
          )}
          <div className="text-[#374151] text-[14px] font-medium mb-4">Dear {salutationName},</div>

          <div className="space-y-4">
            {paragraphs.map((para, idx) => (
              <p key={idx} className="whitespace-pre-line">
                {para}
              </p>
            ))}
          </div>

          {showWorkspaceCta && workspaceUrl && (
            <div className="my-5 p-4 rounded-lg bg-[#f8f5fc] border border-[#e5d8f3]">
              <div
                className="text-[10.5px] font-bold tracking-wider uppercase mb-1"
                style={{ color: sidebarColor }}
              >
                Interactive Candidate Workspace
              </div>
              <p className="text-[12px] text-[#4b5563] mb-3">
                View my 2-page resume, role alignment snapshot, live GitHub &amp; LinkedIn profiles, and
                book an interview slot directly:
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <a
                  href={workspaceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block text-white font-bold text-[12px] px-4 py-2 rounded-lg transition"
                  style={{ backgroundColor: sidebarColor, ...(docFontFamily ? { fontFamily: docFontFamily } : {}) }}
                >
                  Open Candidate Workspace &rarr;
                </a>
                {role?.resumeUrl && (
                  <a
                    href={role.resumeUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-[12px] underline"
                    style={{ color: sidebarColor }}
                  >
                    Download 2-Page Resume PDF
                  </a>
                )}
              </div>
            </div>
          )}

          <div className="mt-7 mb-2.5">Warm regards,</div>
          {fullName && <div className="text-[#111827] font-bold text-[15px] mb-6">{fullName}</div>}

          {(p.qr_code_url || workspaceUrl) && (
            <div className="mt-auto pt-4 flex items-center gap-3.5 border-t border-slate-100">
              {p.qr_code_url && (
                <img
                  src={p.qr_code_url}
                  alt={`${fullName} QR Code`}
                  className={`${compact ? 'w-14 h-14' : 'w-16 h-16'} object-contain`}
                />
              )}
              {workspaceUrl && (
                <div className="text-[11px] text-[#6b7280] leading-snug break-all">
                  <div className="font-bold" style={{ color: sidebarColor }}>
                    Interactive Candidate Workspace
                  </div>
                  <div>{workspaceUrl}</div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
