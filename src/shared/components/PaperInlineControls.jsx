import React from 'react';

function applyHoverHighlight(el, hovering) {
  if (!el || document.activeElement === el) return;
  el.style.borderColor = hovering ? 'var(--border-strong)' : 'transparent';
}

function applyFocusHighlight(el, focused) {
  if (!el) return;
  if (focused) {
    el.style.borderColor = 'var(--accent)';
    el.style.backgroundColor = 'color-mix(in srgb, var(--accent) 8%, transparent)';
  } else {
    el.style.borderColor = 'transparent';
    el.style.backgroundColor = 'transparent';
  }
}

export function PaperInput({
  value,
  onChange,
  type = 'text',
  autoSize = false,
  className = '',
  style = {},
  ariaLabel,
  placeholder = '',
}) {
  const displayValue = value ?? '';

  const handleChange = (e) => {
    if (type === 'number') {
      const cleaned = e.target.value.replace(/[^0-9.]/g, '');
      onChange(cleaned === '' ? 0 : Number(cleaned));
    } else {
      onChange(e.target.value);
    }
  };

  if (autoSize) {
    return (
      <span className="inline-grid align-baseline max-w-full">
        <span
          aria-hidden="true"
          className={`col-start-1 row-start-1 invisible whitespace-pre px-0.5 ${className}`}
          style={{ font: 'inherit', ...style }}
        >
          {String(displayValue || placeholder || ' ')}
        </span>
        <input
          type={type === 'number' ? 'text' : type}
          inputMode={type === 'number' ? 'decimal' : undefined}
          value={displayValue}
          onChange={handleChange}
          aria-label={ariaLabel}
          placeholder={placeholder}
          className={`col-start-1 row-start-1 bg-transparent border border-transparent rounded-sm box-border transition-colors focus:outline-none ${className}`}
          style={{
            color: 'inherit',
            font: 'inherit',
            padding: '0 2px',
            width: 0,
            minWidth: '100%',
            ...style,
          }}
          onMouseEnter={(e) => applyHoverHighlight(e.currentTarget, true)}
          onMouseLeave={(e) => applyHoverHighlight(e.currentTarget, false)}
          onFocus={(e) => applyFocusHighlight(e.currentTarget, true)}
          onBlur={(e) => applyFocusHighlight(e.currentTarget, false)}
        />
      </span>
    );
  }

  return (
    <input
      type={type}
      value={displayValue}
      onChange={(e) => onChange(type === 'number' ? Number(e.target.value) : e.target.value)}
      aria-label={ariaLabel}
      placeholder={placeholder}
      className={`bg-transparent border border-transparent rounded-sm px-1 py-0.5 transition-colors focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${className}`}
      style={{
        color: 'inherit',
        font: 'inherit',
        ...style,
      }}
      onMouseEnter={(e) => applyHoverHighlight(e.currentTarget, true)}
      onMouseLeave={(e) => applyHoverHighlight(e.currentTarget, false)}
      onFocus={(e) => applyFocusHighlight(e.currentTarget, true)}
      onBlur={(e) => applyFocusHighlight(e.currentTarget, false)}
    />
  );
}

export function PaperTextarea({
  value,
  onChange,
  rows = 2,
  className = '',
  style = {},
  ariaLabel,
  placeholder = '',
}) {
  const displayValue = value ?? '';

  return (
    <div className="grid w-full">
      <div
        aria-hidden="true"
        className={`col-start-1 row-start-1 invisible whitespace-pre-wrap break-words px-1 py-0.5 ${className}`}
        style={{
          font: 'inherit',
          lineHeight: 'inherit',
          minHeight: `${rows * 1.4}em`,
          ...style,
        }}
      >
        {String(displayValue || placeholder) + '\n'}
      </div>
      <textarea
        rows={rows}
        value={displayValue}
        onChange={(e) => onChange(e.target.value)}
        aria-label={ariaLabel}
        placeholder={placeholder}
        className={`col-start-1 row-start-1 w-full h-full bg-transparent border border-transparent rounded-sm px-1 py-0.5 resize-none overflow-hidden transition-colors focus:outline-none ${className}`}
        style={{
          color: 'inherit',
          font: 'inherit',
          lineHeight: 'inherit',
          minHeight: `${rows * 1.4}em`,
          ...style,
        }}
        onMouseEnter={(e) => applyHoverHighlight(e.currentTarget, true)}
        onMouseLeave={(e) => applyHoverHighlight(e.currentTarget, false)}
        onFocus={(e) => applyFocusHighlight(e.currentTarget, true)}
        onBlur={(e) => applyFocusHighlight(e.currentTarget, false)}
      />
    </div>
  );
}

export function PaperSelect({
  value,
  onChange,
  options = [],
  className = '',
  style = {},
  ariaLabel,
}) {
  return (
    <select
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
      aria-label={ariaLabel}
      className={`bg-transparent border border-transparent rounded-sm px-1 py-0.5 cursor-pointer transition-colors focus:outline-none ${className}`}
      style={{
        color: 'inherit',
        font: 'inherit',
        ...style,
      }}
      onMouseEnter={(e) => applyHoverHighlight(e.currentTarget, true)}
      onMouseLeave={(e) => applyHoverHighlight(e.currentTarget, false)}
      onFocus={(e) => applyFocusHighlight(e.currentTarget, true)}
      onBlur={(e) => applyFocusHighlight(e.currentTarget, false)}
    >
      {options.map((opt) => (
        <option key={opt} value={opt}>
          {opt}
        </option>
      ))}
    </select>
  );
}
