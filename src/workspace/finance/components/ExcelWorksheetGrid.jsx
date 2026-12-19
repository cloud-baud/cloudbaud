import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Save,
  Copy,
  ClipboardPaste,
  Bold,
  Italic,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Plus,
  Lock,
  LockOpen,
  Sigma,
  MessageSquare,
  CheckCircle2,
  XCircle,
  Upload,
  Download,
  Printer,
  FileSpreadsheet,
  FileText,
  PanelLeftOpen,
  PanelLeftClose,
  PanelRightOpen,
  PanelRightClose,
  Maximize2,
  Minimize2,
  LayoutGrid,
  ExternalLink,
  Table,
  Sparkles,
  Search,
  Filter,
  X,
  Send
} from 'lucide-react';
import { updateTaxCell } from '../api/taxService';
import { fetchTaxDriveLinks, getCachedTaxDriveLinks, saveTaxDriveLinks, deriveSheetLabel } from '../api/taxDriveLinksService';
import { DataGrid } from 'synolic.core/blueprints';
import SpreadsheetPreview from './SpreadsheetPreview';
import MonthlyLedgerGrid from './MonthlyLedgerGrid';
import { SUMMARY_TAB_NAMED_ROWS, SUMMARY_TAB_NAMED_RANGES, GOOGLE_SHEET_YEAR_COLUMNS, getNamedCell, CONNECTED_TAX_NODES, findConnectedNode } from '../data/taxNamedRanges';
import { EXTRACTED_SHEET_THREADS } from '../data/extractedTaxSheetComments';
import { ASSEMBLED_SCHEDULES_BY_YEAR } from '../data/assembledWorksheetData';
import { DEFAULT_TAX_YEARS } from '../api/taxYearsService';
import { TAX_SHEET_URL } from '@/shared/lib/appConfig';
import { Link2 } from 'lucide-react';

export const DEFAULT_GOOGLE_SHEET_URL = TAX_SHEET_URL;

export function formatGoogleSheetEmbedUrl(rawUrl) {
  if (!rawUrl) return '';
  const cleanUrl = rawUrl.trim();
  if (cleanUrl.includes('htmlembed') || cleanUrl.includes('pubhtml')) {
    return cleanUrl;
  }
  const baseUrl = cleanUrl.split('?')[0].replace(/\/edit.*$/, '');
  return `${baseUrl}/edit?usp=sharing`;
}

export default function ExcelWorksheetGrid({
  year = 2022,
  years = DEFAULT_TAX_YEARS,
  onYearChange,
  accounts = [],
  entries = [],
  selectedCat,
  setSelectedCat,
  setSelectedDoc,
  setSelectedFormLine,
  onSelectAndSwitch,
  threads = {},
  openReviewPanel,
  onSaveCell,
  isDocsCollapsed = false,
  setIsDocsCollapsed,
  isFormCollapsed = false,
  setIsFormCollapsed,
  activeSheet: controlledActiveSheet,
  onActiveSheetChange,
  activeConnectedNode,
  setActiveConnectedNode,
  hoveredConnectedNode,
  setHoveredConnectedNode,
  googleSheetUrl: controlledGoogleSheetUrl,
  googleSheetName: controlledGoogleSheetName,
  googleDriveFolderUrl: controlledGoogleDriveFolderUrl,
  recentDriveSheets: controlledRecentDriveSheets,
  localWorkbook = null,
  onOpenLocalWorkbook,
  onCloseCurrentFile,
  onSaveDriveLinks
}) {
  const [internalDriveLinks, setInternalDriveLinks] = useState(() => getCachedTaxDriveLinks());

  useEffect(() => {
    if (controlledGoogleSheetUrl !== undefined) return;
    let cancelled = false;
    (async () => {
      const loaded = await fetchTaxDriveLinks();
      if (!cancelled && loaded) {
        setInternalDriveLinks({
          sheetUrl: loaded.sheetUrl || '',
          sheetName: loaded.sheetName || '',
          driveFolderUrl: loaded.driveFolderUrl || '',
          recentSheets: loaded.recentSheets || [],
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [controlledGoogleSheetUrl]);

  const googleSheetUrl = controlledGoogleSheetUrl !== undefined ? controlledGoogleSheetUrl : internalDriveLinks.sheetUrl;
  const googleSheetName = controlledGoogleSheetName !== undefined
    ? controlledGoogleSheetName
    : (internalDriveLinks.sheetName || deriveSheetLabel(googleSheetUrl));
  const googleDriveFolderUrl = controlledGoogleDriveFolderUrl !== undefined ? controlledGoogleDriveFolderUrl : internalDriveLinks.driveFolderUrl;
  const recentDriveSheets = Array.isArray(controlledRecentDriveSheets)
    ? controlledRecentDriveSheets
    : (internalDriveLinks.recentSheets || []);

  const [isEditingSheetUrl, setIsEditingSheetUrl] = useState(false);
  const [sheetUrlInput, setSheetUrlInput] = useState(googleSheetUrl);
  const [sheetNameInput, setSheetNameInput] = useState(googleSheetName);
  const [driveFolderUrlInput, setDriveFolderUrlInput] = useState(googleDriveFolderUrl);
  const [driveLinkSaving, setDriveLinkSaving] = useState(false);
  const [driveLinkFeedback, setDriveLinkFeedback] = useState(null);
  const localWorkbookInputRef = useRef(null);

  useEffect(() => {
    setSheetUrlInput(googleSheetUrl || '');
  }, [googleSheetUrl]);

  useEffect(() => {
    setSheetNameInput(googleSheetName || '');
  }, [googleSheetName]);

  useEffect(() => {
    setDriveFolderUrlInput(googleDriveFolderUrl || '');
  }, [googleDriveFolderUrl]);

  const applySavedDriveResult = (result) => {
    if (controlledGoogleSheetUrl === undefined) {
      setInternalDriveLinks({
        sheetUrl: result.sheetUrl || '',
        sheetName: result.sheetName || '',
        driveFolderUrl: result.driveFolderUrl || '',
        recentSheets: result.recentSheets || internalDriveLinks.recentSheets || [],
      });
    }
    setIsEditingSheetUrl(false);
    const ts = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', timeZoneName: 'short' });
    setDriveLinkFeedback({
      type: 'ok',
      text: `${result.persistedToSpoke ? 'Saved to Spoke' : 'Saved locally'} (${ts})`,
    });
  };

  const handleSubmitDriveLinks = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    setDriveLinkSaving(true);
    setDriveLinkFeedback(null);
    try {
      const saver = onSaveDriveLinks || saveTaxDriveLinks;
      const result = await saver({
        sheetUrl: sheetUrlInput,
        sheetName: sheetNameInput,
        driveFolderUrl: driveFolderUrlInput,
        recentSheets: recentDriveSheets,
      });
      if (!result?.ok) {
        setDriveLinkFeedback({
          type: 'error',
          text: result?.error || 'Please enter a valid Google Drive URL.',
        });
        return;
      }
      applySavedDriveResult(result);
    } finally {
      setDriveLinkSaving(false);
    }
  };

  const handleSelectRecentSheet = async (entry) => {
    if (!entry?.sheet_url) return;
    setDriveLinkSaving(true);
    setDriveLinkFeedback(null);
    try {
      const saver = onSaveDriveLinks || saveTaxDriveLinks;
      const result = await saver({
        sheetUrl: entry.sheet_url,
        sheetName: entry.label || '',
        driveFolderUrl: entry.drive_folder_url || googleDriveFolderUrl,
        recentSheets: recentDriveSheets,
      });
      if (!result?.ok) {
        setDriveLinkFeedback({
          type: 'error',
          text: result?.error || 'Could not open selected Google Drive Sheet.',
        });
        return;
      }
      applySavedDriveResult(result);
    } finally {
      setDriveLinkSaving(false);
    }
  };

  const handleLocalWorkbookFileChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    onOpenLocalWorkbook?.(file);
  };

  const [internalActiveSheet, setInternalActiveSheet] = useState(() => {
    try {
      return localStorage.getItem('cloudbaud_active_tax_sheet') || 'googlesheet';
    } catch {
      return 'googlesheet';
    }
  });
  const activeSheet = controlledActiveSheet !== undefined ? controlledActiveSheet : internalActiveSheet;
  const setActiveSheet = (sheet) => {
    if (onActiveSheetChange) {
      onActiveSheetChange(sheet);
    } else {
      setInternalActiveSheet(sheet);
    }
    try {
      localStorage.setItem('cloudbaud_active_tax_sheet', sheet);
    } catch {}
  };

  // Google Sheet Comments Sidebar state (optional overlay, false by default since Google Sheet has native comments)
  const [showCommentsSidebar, setShowCommentsSidebar] = useState(false);
  const [commentFilterTab, setCommentFilterTab] = useState('all'); // 'all' | 'for_you'
  const [commentSheetFilter, setCommentSheetFilter] = useState('all'); // 'all' | 'Summary' | 'CB' | 'OC' | 'CC' | 'Roberto'
  const [commentSearchQuery, setCommentSearchQuery] = useState('');
  const [newCommentText, setNewCommentText] = useState('');
  const [newCommentCell, setNewCommentCell] = useState('Summary!E6');
  const [sheetCommentsList, setSheetCommentsList] = useState(() => {
    try {
      const saved = localStorage.getItem('tax_sheet_custom_comments');
      const custom = saved ? JSON.parse(saved) : [];
      return [...custom, ...Object.values(EXTRACTED_SHEET_THREADS)];
    } catch {
      return Object.values(EXTRACTED_SHEET_THREADS);
    }
  });

  // Listen to TaxRibbon commands for Comments, Open File, and URL Editing
  useEffect(() => {
    const handleToggleComments = () => setShowCommentsSidebar(prev => !prev);
    const handleEditUrl = () => setIsEditingSheetUrl(prev => !prev);
    const handleOpenFile = () => setIsEditingSheetUrl(true);
    window.addEventListener('tax_ribbon_toggle_comments', handleToggleComments);
    window.addEventListener('tax_ribbon_edit_sheet_url', handleEditUrl);
    window.addEventListener('tax_ribbon_open_file', handleOpenFile);
    return () => {
      window.removeEventListener('tax_ribbon_toggle_comments', handleToggleComments);
      window.removeEventListener('tax_ribbon_edit_sheet_url', handleEditUrl);
      window.removeEventListener('tax_ribbon_open_file', handleOpenFile);
    };
  }, []);

  const handleAddSheetComment = () => {
    if (!newCommentText.trim()) return;
    const newThread = {
      id: `th_custom_${Date.now()}`,
      targetType: 'worksheet_row',
      targetId: newCommentCell,
      targetTitle: `[${newCommentCell}] Comment`,
      cellRef: newCommentCell.split('!')[1] || newCommentCell,
      sheetName: newCommentCell.split('!')[0] || 'Summary',
      year: year,
      status: 'pending',
      comments: [
        {
          id: `c_${Date.now()}`,
          authorName: 'Jishnu Nath',
          authorRole: 'Owner',
          authorInitials: 'JN',
          text: newCommentText.trim(),
          createdAt: new Date().toISOString(),
          decision: null
        }
      ]
    };

    const updated = [newThread, ...sheetCommentsList];
    setSheetCommentsList(updated);
    setNewCommentText('');
    try {
      const saved = localStorage.getItem('tax_sheet_custom_comments');
      const existing = saved ? JSON.parse(saved) : [];
      localStorage.setItem('tax_sheet_custom_comments', JSON.stringify([newThread, ...existing]));
    } catch {}
  };

  // Filtered comments for the sidebar
  const filteredComments = sheetCommentsList.filter(th => {
    if (commentFilterTab === 'for_you') {
      const hasDavid = th.comments?.some(c => (c.text || '').toLowerCase().includes('david') || (c.authorName || '').toLowerCase().includes('david'));
      if (!hasDavid) return false;
    }
    if (commentSheetFilter !== 'all') {
      const sName = (th.sheetName || '').toLowerCase();
      if (!sName.includes(commentSheetFilter.toLowerCase())) return false;
    }
    if (commentSearchQuery.trim()) {
      const q = commentSearchQuery.toLowerCase();
      const matchText = th.comments?.some(c => (c.text || '').toLowerCase().includes(q) || (c.authorName || '').toLowerCase().includes(q));
      const matchCell = (th.cellRef || '').toLowerCase().includes(q) || (th.sheetName || '').toLowerCase().includes(q);
      if (!matchText && !matchCell) return false;
    }
    return true;
  });
  const [activeTab, setActiveTab] = useState('home'); // 'file' | 'home' | 'insert' | 'data' | 'view'
  const [viewMode, setViewMode] = useState('focused'); // 'focused' (single year) | 'multi' (2017-2025)
  const [gridData, setGridData] = useState({});
  const [selectedCell, setSelectedCell] = useState({ rowId: 'w2_wages', colKey: year, address: 'B2' });
  const [formulaValue, setFormulaValue] = useState('');
  const [editingCell, setEditingCell] = useState(null); // { rowId, colKey }
  const [editInputValue, setEditInputValue] = useState('');
  const [clipboardValue, setClipboardValue] = useState(null);
  const [isLocked, setIsLocked] = useState(false);
  const [isBold, setIsBold] = useState(false);
  const [isItalic, setIsItalic] = useState(false);
  const [alignment, setAlignment] = useState('right');
  const uploadInputRef = useRef(null);

  // Multi-year columns list
  const multiYears = years && years.length > 0 ? years : DEFAULT_TAX_YEARS;
  const columns = viewMode === 'multi' ? multiYears : [year];

  // Helper to compute canonical Google Sheet cell coordinates
  const getCellAddress = useCallback((rowIdx, colYear) => {
    const colLetter = GOOGLE_SHEET_YEAR_COLUMNS[Number(colYear)] || 'F';
    const rowNumber = rowIdx + 2; // row 1 is header
    return `${colLetter}${rowNumber}`;
  }, []);

  // Transferred items from checklist
  const [transferredItems, setTransferredItems] = useState(() => {
    try {
      const saved = localStorage.getItem(`tax_transferred_cells_${year}`);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(`tax_transferred_cells_${year}`);
      setTransferredItems(saved ? JSON.parse(saved) : {});
    } catch {
      setTransferredItems({});
    }
  }, [year]);

  // Cell status management (WIP, Ready for CPA Review, Question for CPA, Filed with CPA, Filed with IRS)
  const [cellStatuses, setCellStatuses] = useState(() => {
    try {
      const saved = localStorage.getItem('tax_cell_statuses');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const updateCellStatus = (rowName, colYear, newStatus) => {
    const key = `${rowName}_${colYear}`;
    const updated = { ...cellStatuses, [key]: newStatus };
    setCellStatuses(updated);
    try {
      localStorage.setItem('tax_cell_statuses', JSON.stringify(updated));
    } catch {}
  };

  // Recent transfer animation flash set
  const [flashingCells, setFlashingCells] = useState({});

  const triggerCellFlash = (rowName, colYear) => {
    const key = `${rowName}_${colYear}`;
    setFlashingCells(prev => ({ ...prev, [key]: true }));
    setTimeout(() => {
      setFlashingCells(prev => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }, 2500);
  };

  // Listen for cross-pane transfer events to auto-update cell status and flash
  useEffect(() => {
    const handleTransferEvent = (e) => {
      const { rowName, year: targetYear, status } = e.detail || {};
      if (rowName && targetYear) {
        updateCellStatus(rowName, targetYear, status || 'ready_cpa');
        triggerCellFlash(rowName, targetYear);
        try {
          const saved = localStorage.getItem(`tax_transferred_cells_${targetYear}`);
          if (saved) setTransferredItems(JSON.parse(saved));
        } catch {}
      }
    };
    window.addEventListener('tax_cell_transferred', handleTransferEvent);
    return () => window.removeEventListener('tax_cell_transferred', handleTransferEvent);
  }, []);

  // Populate grid data from props entries
  useEffect(() => {
    const map = {};
    accounts.forEach(acc => {
      map[acc.name] = map[acc.name] || {};
      const entry = entries.find(e => e.category_id === acc.id);
      if (entry?.amount !== undefined) {
        map[acc.name][year] = entry.amount;
      }
    });

    // Multi-year first-attempt assembled baselines (2017-2025) from all 49 workbook tabs
    const defaults = {
      'W2 Wages': {},
      'Taxes Withheld': {},
      'Comfort Foods': {},
      'CloudBaud LLC': {},
      'Home Office & Utilities': {},
      'Rental Olympic Court': { 2025: 13977.15, 2024: 11739.78, 2023: 11027.41, 2022: 6830.57, 2021: 8146.39, 2020: 8311.70, 2019: 4373.59, 2018: 0, 2017: 0 },
      'Rental Cherry Crest': { 2025: 21019.10, 2024: 17808.93, 2023: 18752.84, 2022: 14985.02, 2021: 21747.96, 2020: 0, 2019: -1581.93, 2018: 0, 2017: 0 },
      'Rental Woodridge': { 2025: 21173.48, 2024: 22465.00, 2023: -24945.34, 2022: 0, 2021: 0, 2020: 0, 2019: 0, 2018: 0, 2017: 0 },
      'SEP IRA': {},
    };
    Object.values(ASSEMBLED_SCHEDULES_BY_YEAR || {}).forEach((yrData) => {
      const y = Number(yrData?.year);
      if (!Number.isFinite(y)) return;
      defaults['W2 Wages'][y] = yrData.w2Box1;
      defaults['Taxes Withheld'][y] = yrData.w2Box2;
      defaults['Comfort Foods'][y] = yrData.schCRobertos;
      defaults['CloudBaud LLC'][y] = yrData.schCCloudBaud;
      defaults['Home Office & Utilities'][y] = yrData.homeOffice8829;
      defaults['SEP IRA'][y] = yrData.sepIra;
    });

    accounts.forEach(acc => {
      if (defaults[acc.name]) {
        map[acc.name] = { ...defaults[acc.name], ...map[acc.name] };
      }
    });

    setGridData(prev => ({ ...defaults, ...prev, ...map }));
  }, [accounts, entries, year]);

  // Active cell helper
  const getCellValue = useCallback((rowName, colKey) => {
    return gridData[rowName]?.[colKey] ?? '';
  }, [gridData]);

  // Update formula bar on cell selection
  useEffect(() => {
    if (selectedCell) {
      const val = getCellValue(selectedCell.rowName || selectedCell.rowId, selectedCell.colKey);
      setFormulaValue(val !== '' && val !== null ? String(val) : '');
    }
  }, [selectedCell, getCellValue]);

  // Cell click handler
  const handleCellClick = (acc, colYear, colIdx, rowIdx) => {
    const colLetter = String.fromCharCode(66 + colIdx); // B, C, D...
    const rowNum = rowIdx + 2;
    const address = `${colLetter}${rowNum}`;

    setSelectedCell({
      rowId: acc.id,
      rowName: acc.name,
      colKey: colYear,
      address: address
    });

    // Notify parent to sync selection across other 2 panes
    setSelectedCat?.(acc);
    onSelectAndSwitch?.('worksheet', { categoryId: acc.id, categoryName: acc.name, year: colYear });
  };

  // Cell double click (start inline edit)
  const handleCellDoubleClick = (acc, colYear) => {
    if (isLocked) return;
    setEditingCell({ rowName: acc.name, colYear });
    const currentVal = getCellValue(acc.name, colYear);
    setEditInputValue(currentVal !== '' && currentVal !== null ? String(currentVal) : '');
  };

  // Save cell edit
  const handleSaveEdit = async (rowName, colYear, value) => {
    const numVal = parseFloat(value);
    const finalVal = isNaN(numVal) ? value : numVal;

    // Optimistic state update
    setGridData(prev => ({
      ...prev,
      [rowName]: {
        ...(prev[rowName] || {}),
        [colYear]: finalVal
      }
    }));

    setEditingCell(null);

    // Persist via Supabase or callback
    try {
      const cat = accounts.find(a => a.name === rowName);
      if (cat?.id && typeof finalVal === 'number') {
        await updateTaxCell(cat.id, colYear, finalVal);
      }
      onSaveCell?.({ categoryName: rowName, year: colYear, amount: finalVal });
    } catch (err) {
      console.error('Failed to save cell update:', err);
    }
  };

  // Formula bar change handler
  const handleFormulaBarChange = (e) => {
    const val = e.target.value;
    setFormulaValue(val);
    if (selectedCell?.rowName && selectedCell?.colKey) {
      handleSaveEdit(selectedCell.rowName, selectedCell.colKey, val);
    }
  };

  // Upload custom spreadsheet (CSV / XLSX)
  const handleUploadSpreadsheet = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    alert(`Importing ${file.name} to tax worksheet matrix...`);
  };

  // Column Auto-Sum calculator
  const calculateColumnTotal = (colYear) => {
    let sum = 0;
    accounts.forEach(acc => {
      const val = gridData[acc.name]?.[colYear];
      if (typeof val === 'number') {
        sum += val;
      } else if (typeof val === 'string') {
        const parsed = parseFloat(val);
        if (!isNaN(parsed)) sum += parsed;
      }
    });
    return sum;
  };

  return (
    <div className="flex flex-col h-full bg-[#090e18] text-white text-xs select-none overflow-hidden">
      {/* Hidden File Input for Spreadsheet Upload */}
      <input
        ref={uploadInputRef}
        type="file"
        accept=".csv,.xlsx,.xls,.txt"
        onChange={handleUploadSpreadsheet}
        className="hidden"
      />
      <input
        ref={localWorkbookInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        onChange={handleLocalWorkbookFileChange}
        className="hidden"
      />

      {/* ── CONDITIONAL RENDER: LIVE GOOGLE SHEET vs CALCULATION GRID vs XLSX ── */}
      {activeSheet === 'googlesheet' ? (
        <div className="flex-1 w-full h-full min-h-0 bg-slate-950 relative overflow-hidden flex flex-col">

          {/* Quick URL Setup / Switch / Open Bar */}
          {isEditingSheetUrl && (
            <div
              className="px-3 py-2 space-y-2 text-xs shrink-0 border-b"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border)',
                color: 'var(--text-primary)',
              }}
            >
              <form onSubmit={handleSubmitDriveLinks} className="flex items-center gap-2 flex-wrap">
                <input
                  type="text"
                  value={sheetNameInput}
                  onChange={(e) => setSheetNameInput(e.target.value)}
                  placeholder="Workbook label (optional)"
                  className="w-44 rounded px-2 py-1 text-xs border focus:outline-none"
                  style={{
                    backgroundColor: 'var(--bg-card)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-primary)',
                  }}
                />
                <input
                  type="url"
                  value={sheetUrlInput}
                  onChange={(e) => setSheetUrlInput(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/..."
                  className="flex-1 min-w-[220px] rounded px-2 py-1 text-xs font-mono border focus:outline-none"
                  style={{
                    backgroundColor: 'var(--bg-card)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-primary)',
                  }}
                />
                <input
                  type="url"
                  value={driveFolderUrlInput}
                  onChange={(e) => setDriveFolderUrlInput(e.target.value)}
                  placeholder="Optional Drive folder URL"
                  className="flex-1 min-w-[180px] rounded px-2 py-1 text-xs font-mono border focus:outline-none"
                  style={{
                    backgroundColor: 'var(--bg-card)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-primary)',
                  }}
                />
                <button
                  type="submit"
                  disabled={driveLinkSaving}
                  className="px-3 py-1 rounded font-semibold text-xs transition cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--bg-primary)',
                  }}
                >
                  {driveLinkSaving ? 'Opening...' : 'Save & Open'}
                </button>
                {onOpenLocalWorkbook && (
                  <button
                    type="button"
                    onClick={() => localWorkbookInputRef.current?.click()}
                    className="px-2.5 py-1 rounded border text-xs font-medium transition cursor-pointer inline-flex items-center gap-1"
                    style={{
                      backgroundColor: 'var(--bg-card)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <Upload className="size-3.5" />
                    <span>Open Local .xlsx</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsEditingSheetUrl(false)}
                  aria-label="Close Open / Switch File bar"
                  title="Close"
                  className="p-1 rounded border transition cursor-pointer"
                  style={{
                    borderColor: 'var(--border)',
                    color: 'var(--text-muted)',
                  }}
                >
                  <X className="size-3.5" />
                </button>
                {driveLinkFeedback && (
                  <span
                    className="text-[11px] font-medium"
                    style={{
                      color: driveLinkFeedback.type === 'error' ? 'var(--status-err)' : 'var(--status-ok)',
                    }}
                  >
                    {driveLinkFeedback.text}
                  </span>
                )}
              </form>

              {recentDriveSheets.length > 0 && (
                <div
                  className="border-t pt-1.5 divide-y"
                  style={{ borderColor: 'var(--border)' }}
                >
                  {recentDriveSheets.slice(0, 6).map((entry) => {
                    const isCurrent = entry.sheet_url === googleSheetUrl;
                    return (
                      <div
                        key={entry.sheet_url}
                        className="py-1 flex items-center justify-between gap-2 text-xs"
                        style={{ borderColor: 'var(--border)' }}
                      >
                        <div className="min-w-0 flex items-center gap-2 truncate">
                          <FileSpreadsheet className="size-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                          <span className="font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                            {entry.label}
                          </span>
                          <span className="font-mono text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                            {entry.sheet_url}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={driveLinkSaving || isCurrent}
                          onClick={() => handleSelectRecentSheet(entry)}
                          className="px-2 py-0.5 rounded border text-[11px] font-medium shrink-0 cursor-pointer disabled:opacity-50"
                          style={{
                            borderColor: 'var(--border)',
                            backgroundColor: isCurrent ? 'var(--accent-soft)' : 'var(--bg-card)',
                            color: isCurrent ? 'var(--accent)' : 'var(--text-primary)',
                          }}
                        >
                          {isCurrent ? 'Active' : 'Open'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Transferred Named Cells Ribbon */}
          {Object.keys(transferredItems).length > 0 && (
            <div className="bg-[#10172a] border-b border-amber-500/30 px-3 py-2 flex items-center justify-between gap-2 text-xs shrink-0 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/80 text-amber-300 font-bold text-[10px]">
                  <Sparkles className="size-3 text-amber-400" />
                  <span>Transferred from Checklist ({year}):</span>
                </span>
                {Object.entries(transferredItems).filter(([k]) => !k.includes('_box') && !k.includes('_amount')).map(([key, item]) => {
                  const namedRow = SUMMARY_TAB_NAMED_ROWS.find(r => r.prefix === item.namedCell?.replace(/_\d{4}$/, ''));
                  const rowIdx = namedRow ? accounts.findIndex(a => a.name === namedRow.accountName) : -1;
                  const cellCoord = rowIdx !== -1 ? getCellAddress(rowIdx, year) : 'Cell';

                  return (
                    <button
                      key={key}
                      onClick={() => {
                        setActiveSheet('worksheet');
                        if (namedRow) {
                          const rIdx = accounts.findIndex(a => a.name === namedRow.accountName);
                          setSelectedCell({ rowName: namedRow.accountName, colKey: year, address: getCellAddress(rIdx !== -1 ? rIdx : 0, year) });
                        }
                      }}
                      className="flex items-center gap-1.5 px-2 py-1 rounded bg-slate-900 border-2 border-amber-400/90 hover:border-amber-300 text-white text-[10px] font-mono transition hover:bg-slate-800 shadow-[0_0_8px_rgba(251,191,36,0.3)] cursor-pointer group"
                      title="Click to view & highlight in Calculation Grid"
                    >
                      <span className="px-1 py-0.5 rounded bg-amber-500/30 text-amber-200 font-bold text-[10px] border border-amber-400/60">
                        Summary!{cellCoord}
                      </span>
                      <span className="text-emerald-300 font-bold">{item.amount}</span>
                      <span className="text-blue-300 font-semibold">[{item.namedCell}]</span>
                      <span className="px-1 rounded bg-amber-500/20 text-[10px] text-amber-300 border border-amber-500/40 font-sans font-bold">
                        Ready for CPA
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Main Layout: Google Sheet Embed (or Inline Connect Prompt) + Comments Sidebar */}
          {(() => {
            const embedUrl = formatGoogleSheetEmbedUrl(googleSheetUrl);
            const sheetIdMatch = String(googleSheetUrl || '').match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
            const shortSheetId = sheetIdMatch?.[1] ? `${sheetIdMatch[1].slice(0, 12)}…` : '';
            return (
              <div
                className="flex-1 w-full h-full min-h-0 flex flex-row overflow-hidden"
                style={{ backgroundColor: 'var(--bg-surface)' }}
              >
                {embedUrl ? (
                  <div className="flex-1 w-full h-full min-h-0 min-w-0 flex flex-col">
                    <div
                      className="px-3 py-1.5 border-b flex items-center justify-between gap-2 text-xs shrink-0"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <div className="min-w-0 flex items-center gap-2 truncate">
                        <FileSpreadsheet className="size-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                        <span className="font-semibold truncate">{googleSheetName || 'Google Drive Sheet'}</span>
                        {shortSheetId && (
                          <span className="font-mono text-[11px] shrink-0" style={{ color: 'var(--text-muted)' }}>
                            ({shortSheetId})
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setIsEditingSheetUrl((v) => !v)}
                          className="px-2 py-0.5 rounded border text-[11px] font-medium transition cursor-pointer"
                          style={{
                            backgroundColor: 'var(--bg-card)',
                            borderColor: 'var(--border)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          Open / Switch
                        </button>
                        {onCloseCurrentFile && (
                          <button
                            type="button"
                            onClick={onCloseCurrentFile}
                            aria-label="Close current file"
                            title="Close current file (keeps file untouched in Google Drive)"
                            className="p-1 rounded border transition cursor-pointer"
                            style={{
                              backgroundColor: 'var(--bg-card)',
                              borderColor: 'var(--border)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            <X className="size-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <iframe
                      src={embedUrl}
                      title={googleSheetName || 'Live Shared Tax Google Sheet'}
                      className="flex-1 w-full h-full border-0 min-w-0 min-h-0"
                      style={{ backgroundColor: 'var(--bg-card)' }}
                      allow="clipboard-read; clipboard-write; fullscreen"
                    />
                  </div>
                ) : (
                  <div
                    className="flex-1 w-full h-full min-h-0 overflow-y-auto flex items-center justify-center p-4 sm:p-6"
                    style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)' }}
                  >
                    <form
                      onSubmit={handleSubmitDriveLinks}
                      className="w-full max-w-lg rounded border p-5 space-y-4"
                      style={{
                        backgroundColor: 'var(--bg-card)',
                        borderColor: 'var(--border)',
                      }}
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className="p-2 rounded border shrink-0"
                          style={{
                            backgroundColor: 'var(--accent-soft)',
                            borderColor: 'var(--border)',
                            color: 'var(--accent)',
                          }}
                        >
                          <FileSpreadsheet className="size-5" />
                        </div>
                        <div className="min-w-0 space-y-1">
                          <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                            Open or Connect Google Drive Sheet
                          </h3>
                          <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                            Workbooks stay strictly in Google Drive (never hardcoded in source files). Paste any Sheet URL below or reopen a recent workbook.
                          </p>
                        </div>
                      </div>

                      <div className="space-y-3">
                        <label className="block space-y-1">
                          <span className="block text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                            Workbook Name (optional)
                          </span>
                          <input
                            type="text"
                            value={sheetNameInput}
                            onChange={(e) => setSheetNameInput(e.target.value)}
                            placeholder="e.g. Consolidated Tax Items - IRS Aligned"
                            className="w-full rounded border px-3 py-2 text-xs focus:outline-none"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              borderColor: 'var(--border)',
                              color: 'var(--text-primary)',
                            }}
                          />
                        </label>

                        <label className="block space-y-1">
                          <span className="block text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                            Google Drive Sheet URL
                          </span>
                          <input
                            type="url"
                            value={sheetUrlInput}
                            onChange={(e) => setSheetUrlInput(e.target.value)}
                            placeholder="https://docs.google.com/spreadsheets/d/..."
                            required
                            className="w-full rounded border px-3 py-2 text-xs font-mono focus:outline-none"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              borderColor: 'var(--border)',
                              color: 'var(--text-primary)',
                            }}
                          />
                        </label>

                        <label className="block space-y-1">
                          <span className="block text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                            Google Drive Tax Folder URL (optional)
                          </span>
                          <input
                            type="url"
                            value={driveFolderUrlInput}
                            onChange={(e) => setDriveFolderUrlInput(e.target.value)}
                            placeholder="https://drive.google.com/drive/folders/..."
                            className="w-full rounded border px-3 py-2 text-xs font-mono focus:outline-none"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              borderColor: 'var(--border)',
                              color: 'var(--text-primary)',
                            }}
                          />
                        </label>
                      </div>

                      {recentDriveSheets.length > 0 && (
                        <div className="space-y-1.5 pt-1">
                          <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                            Recent Google Drive Sheets
                          </div>
                          <div className="border rounded divide-y" style={{ borderColor: 'var(--border)' }}>
                            {recentDriveSheets.map((entry) => (
                              <div
                                key={entry.sheet_url}
                                className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs"
                                style={{ borderColor: 'var(--border)' }}
                              >
                                <span className="truncate font-medium" style={{ color: 'var(--text-primary)' }}>
                                  {entry.label}
                                </span>
                                <button
                                  type="button"
                                  disabled={driveLinkSaving}
                                  onClick={() => handleSelectRecentSheet(entry)}
                                  className="px-2 py-0.5 rounded border text-[11px] font-medium shrink-0 cursor-pointer disabled:opacity-50"
                                  style={{
                                    backgroundColor: 'var(--bg-surface)',
                                    borderColor: 'var(--border)',
                                    color: 'var(--accent)',
                                  }}
                                >
                                  Open
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {driveLinkFeedback && (
                        <div
                          className="text-xs font-medium px-2.5 py-1.5 rounded border"
                          style={{
                            borderColor: 'var(--border)',
                            backgroundColor: 'var(--bg-surface)',
                            color: driveLinkFeedback.type === 'error' ? 'var(--status-err)' : 'var(--status-ok)',
                          }}
                        >
                          {driveLinkFeedback.text}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="submit"
                          disabled={driveLinkSaving}
                          className="px-3.5 py-2 rounded text-xs font-semibold transition cursor-pointer disabled:opacity-50 inline-flex items-center gap-1.5"
                          style={{
                            backgroundColor: 'var(--accent)',
                            color: 'var(--bg-primary)',
                          }}
                        >
                          <Link2 className="size-3.5" />
                          <span>{driveLinkSaving ? 'Opening...' : 'Connect Google Drive Sheet'}</span>
                        </button>
                        {onOpenLocalWorkbook && (
                          <button
                            type="button"
                            onClick={() => localWorkbookInputRef.current?.click()}
                            className="px-3 py-2 rounded border text-xs font-medium transition cursor-pointer inline-flex items-center gap-1.5"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              borderColor: 'var(--border)',
                              color: 'var(--text-primary)',
                            }}
                          >
                            <Upload className="size-3.5" />
                            <span>Open Local .xlsx / .csv</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setActiveSheet('worksheet')}
                          className="px-3 py-2 rounded border text-xs font-medium transition cursor-pointer inline-flex items-center gap-1.5"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          <Table className="size-3.5" />
                          <span>Calculation Grid</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveSheet('xlsx_master')}
                          className="px-3 py-2 rounded border text-xs font-medium transition cursor-pointer inline-flex items-center gap-1.5"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          <FileSpreadsheet className="size-3.5" />
                          <span>Consolidated XLSX</span>
                        </button>
                      </div>
                    </form>
                  </div>
                )}

            {/* Live Google Sheets Comments Sidebar */}
            {showCommentsSidebar && (
              <div className="w-80 md:w-88 border-l border-white/15 bg-[#0e1424] flex flex-col h-full shrink-0 text-white animate-in slide-in-from-right-2 duration-150 shadow-2xl">
                {/* Header */}
                <div className="px-3 py-2.5 border-b border-white/10 flex items-center justify-between bg-[#080d18] shrink-0">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="size-4 text-blue-400" />
                    <h3 className="font-bold text-xs text-white">Comments</h3>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-300 border border-blue-500/30">
                      {filteredComments.length}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setShowCommentsSidebar(false)}
                      className="p-1 rounded hover:bg-white/10 text-white/50 hover:text-white transition"
                      title="Close Comments Sidebar"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                </div>

                {/* Tabs: All comments | For you */}
                <div className="px-3 pt-2 pb-1 border-b border-white/10 flex items-center gap-3 text-xs bg-[#0a0f1c] shrink-0">
                  <button
                    onClick={() => setCommentFilterTab('all')}
                    className={`pb-1.5 font-medium transition text-xs ${
                      commentFilterTab === 'all'
                        ? 'text-blue-400 font-bold border-b-2 border-blue-400'
                        : 'text-white/60 hover:text-white'
                    }`}
                  >
                    All comments
                  </button>
                  <button
                    onClick={() => setCommentFilterTab('for_you')}
                    className={`pb-1.5 font-medium transition text-xs ${
                      commentFilterTab === 'for_you'
                        ? 'text-blue-400 font-bold border-b-2 border-blue-400'
                        : 'text-white/60 hover:text-white'
                    }`}
                  >
                    For you (CPA David)
                  </button>
                </div>

                {/* Filters: Search & Sheet Selector */}
                <div className="p-2 border-b border-white/10 flex items-center gap-1.5 bg-[#090d18] text-xs shrink-0">
                  <div className="relative flex-1">
                    <Search className="size-3 text-white/40 absolute left-2 top-2" />
                    <input
                      type="text"
                      value={commentSearchQuery}
                      onChange={(e) => setCommentSearchQuery(e.target.value)}
                      placeholder="Search comments..."
                      className="w-full bg-slate-900 border border-white/10 rounded pl-7 pr-2 py-1 text-[11px] text-white placeholder:text-white/30 focus:outline-none focus:border-blue-400"
                    />
                  </div>
                  <select
                    value={commentSheetFilter}
                    onChange={(e) => setCommentSheetFilter(e.target.value)}
                    className="bg-slate-900 border border-white/10 rounded px-1.5 py-1 text-[11px] text-white/80 focus:outline-none cursor-pointer"
                  >
                    <option value="all">All sheets</option>
                    <option value="Summary">Summary</option>
                    <option value="CB">CloudBaud (CB)</option>
                    <option value="OC">Olympic Court (OC)</option>
                    <option value="CC">Cherry Crest (CC)</option>
                    <option value="Roberto">Robertos</option>
                  </select>
                </div>

                {/* Start Discussion / Add Comment Box */}
                <div className="p-2.5 border-b border-white/10 bg-[#0d1322] shrink-0">
                  <div className="flex items-center justify-between text-[10px] text-white/60 mb-1">
                    <span className="font-semibold">Start a discussion</span>
                    <input
                      type="text"
                      value={newCommentCell}
                      onChange={(e) => setNewCommentCell(e.target.value)}
                      placeholder="Cell e.g. Summary!E6"
                      className="bg-slate-900 border border-white/15 rounded px-1.5 py-0.5 text-[10px] font-mono text-emerald-300 w-28 text-right outline-none focus:border-emerald-400"
                    />
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={newCommentText}
                      onChange={(e) => setNewCommentText(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') handleAddSheetComment(); }}
                      placeholder="Add comment or @David..."
                      className="flex-1 bg-slate-900 border border-white/15 rounded px-2 py-1 text-xs text-white placeholder:text-white/30 outline-none focus:ring-1 focus:ring-blue-400"
                    />
                    <button
                      onClick={handleAddSheetComment}
                      disabled={!newCommentText.trim()}
                      className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1 transition shadow-sm"
                    >
                      <Send className="size-3" />
                    </button>
                  </div>
                </div>

                {/* Comments List */}
                <div className="flex-1 overflow-y-auto p-2 space-y-2 divide-y divide-white/5">
                  {filteredComments.length === 0 ? (
                    <div className="text-center py-8 text-white/40 text-xs">
                      No comments found matching your filter.
                    </div>
                  ) : (
                    filteredComments.map(th => (
                      <div key={th.id} className="pt-2 first:pt-0 space-y-1.5 bg-slate-900/60 p-2.5 rounded-lg border border-white/5 hover:border-blue-500/40 transition">
                        <div className="flex items-center justify-between text-[11px]">
                          <div className="flex items-center gap-1.5">
                            <span className="size-5 rounded-full bg-blue-600/30 border border-blue-400/50 text-blue-300 font-bold text-[10px] flex items-center justify-center">
                              {th.comments[0]?.authorInitials || 'JN'}
                            </span>
                            <span className="font-semibold text-white text-xs">
                              {th.comments[0]?.authorName || 'Jishnu Nath'}
                            </span>
                          </div>
                          <span className="font-mono text-[10px] font-bold text-amber-300 bg-amber-950/80 border border-amber-400/40 px-1.5 py-0.5 rounded">
                            {th.sheetName}!{th.cellRef}
                          </span>
                        </div>

                        {th.comments.map(c => (
                          <p key={c.id} className="text-xs text-white/80 leading-relaxed font-sans pl-6 whitespace-pre-wrap">
                            {c.text}
                          </p>
                        ))}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
            );
          })()}
        </div>
      ) : activeSheet === 'xlsx_master' ? (
        <div
          className="flex-1 w-full h-full min-h-0 overflow-hidden flex flex-col"
          style={{ backgroundColor: 'var(--bg-surface)' }}
        >
          <div
            className="px-3 py-1.5 border-b flex items-center justify-between gap-2 text-xs shrink-0"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border)',
              color: 'var(--text-primary)',
            }}
          >
            <div className="min-w-0 flex items-center gap-2 truncate">
              <FileSpreadsheet className="size-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
              <span className="font-semibold truncate">
                {localWorkbook?.name || 'Consolidated Tax Items Jishnu & Deepika Nath.xlsx'}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {onOpenLocalWorkbook && (
                <button
                  type="button"
                  onClick={() => localWorkbookInputRef.current?.click()}
                  className="px-2 py-0.5 rounded border text-[11px] font-medium transition cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-card)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-primary)',
                  }}
                >
                  Open Local .xlsx
                </button>
              )}
              {localWorkbook && onCloseCurrentFile && (
                <button
                  type="button"
                  onClick={onCloseCurrentFile}
                  aria-label="Close local workbook"
                  title="Close current local workbook"
                  className="p-1 rounded border transition cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-card)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-muted)',
                  }}
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>
          </div>
          <SpreadsheetPreview
            url={localWorkbook?.url || '/src/workspace/data/Documents - Taxes/Consolidated Tax Items Jishnu & Deepika Nath.xlsx'}
            name={localWorkbook?.name || 'Consolidated Tax Items Jishnu & Deepika Nath.xlsx'}
            className="w-full flex-1 min-h-0"
          />
        </div>
      ) : activeSheet === 'monthly' ? (
        <MonthlyLedgerGrid
          year={year}
          isLocked={isLocked}
          onSaveCell={onSaveCell}
          accounts={accounts}
          openReviewPanel={openReviewPanel}
        />
      ) : (
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          {/* ── EXCEL GRID: Synolic DataGrid (policy blueprint.data_grid, factory.components_from_synolic_only) ── */}
          {(() => {
            const activeNode = CONNECTED_TAX_NODES[activeConnectedNode];
            const hoveredNode = CONNECTED_TAX_NODES[hoveredConnectedNode];
            const findNode = (acc) => Object.values(CONNECTED_TAX_NODES).find(n => n.accountName === acc.name);
            const isNodeCellFor = (node, acc, colYear) =>
              node && node.accountName === acc.name &&
              (Number(colYear) === Number(year) || (Number(colYear) === 2022 && (node.id === 'w2_income' || node.id === 'w2_tax_withheld')));
            const selectedNamedRow = SUMMARY_TAB_NAMED_RANGES.find(r => r.accountName === (selectedCell?.rowName || selectedCell?.rowId));
            const activeNamedCell = selectedNamedRow ? getNamedCell(selectedNamedRow.prefix, selectedCell?.colKey || year) : null;

            const formulaExtras = (
              <>
                {activeNamedCell && (
                  <span
                    className="text-[10px] text-blue-300 font-mono font-semibold bg-blue-500/10 px-1.5 py-0.5 rounded border border-blue-500/20 shrink-0"
                    title={`Named Cell in Google Sheets: [${activeNamedCell}]`}
                  >
                    {activeNamedCell}
                  </span>
                )}
                {activeNode && (
                  <div className="flex items-center gap-1.5 bg-purple-950/90 border border-violet-400/60 rounded px-2 py-0.5 text-[10px] text-violet-200 font-mono shadow-sm shrink-0">
                    <Link2 className="size-3 text-violet-300 animate-pulse" />
                    <span>Connected: [{activeNode.yearCoords[selectedCell?.colKey || year] || activeNode.cellCoord2022}] ↔ Checklist {activeNode.checklistNum} ↔ 1040 {activeNode.form1040LineLabel}</span>
                  </div>
                )}
                {selectedCell?.rowName && (
                  <div className="flex items-center gap-1 shrink-0 bg-slate-900 border border-white/10 rounded px-1.5 py-0.5">
                    <span className="text-[10px] text-white/40 font-medium">Status:</span>
                    <select
                      value={cellStatuses[`${selectedCell.rowName}_${selectedCell.colKey}`] || 'wip'}
                      onChange={(e) => updateCellStatus(selectedCell.rowName, selectedCell.colKey, e.target.value)}
                      className="bg-transparent text-[10px] font-semibold text-blue-300 outline-none cursor-pointer"
                    >
                      <option value="wip" className="bg-slate-900 text-amber-300">Work in Progress</option>
                      <option value="ready_cpa" className="bg-slate-900 text-amber-400 font-bold">Ready for CPA Review</option>
                      <option value="cpa_question" className="bg-slate-900 text-purple-300">Question for CPA</option>
                      <option value="filed_cpa" className="bg-slate-900 text-violet-300">Filed with CPA</option>
                      <option value="filed_irs" className="bg-slate-900 text-emerald-300">Filed with IRS</option>
                    </select>
                  </div>
                )}
              </>
            );

            const gridColumns = [
              {
                key: 'name',
                header: 'Account / Category',
                letter: 'A',
                width: 220,
                pinned: true,
                sortable: false,
                render: (acc) => {
                  const isRowConnected = (activeNode && activeNode.accountName === acc.name) || (hoveredNode && hoveredNode.accountName === acc.name);
                  return (
                    <div
                      className="flex items-center justify-between gap-1 cursor-pointer font-sans"
                      onClick={() => {
                        const matched = findNode(acc);
                        if (matched && setActiveConnectedNode) setActiveConnectedNode(activeConnectedNode === matched.id ? null : matched.id);
                      }}
                    >
                      <span className={isRowConnected ? 'text-violet-200 font-bold' : 'font-medium'}>{acc.name}</span>
                      {isRowConnected && activeNode && (
                        <span className="text-[10px] text-violet-300 font-mono bg-violet-500/15 border border-violet-400/30 px-1 rounded flex items-center gap-1 shrink-0">
                          <Link2 className="size-2 text-violet-400" />
                          <span>{activeNode.form1040LineLabel}</span>
                        </span>
                      )}
                    </div>
                  );
                },
              },
              ...columns.map((colYear) => ({
                key: `y_${colYear}`,
                header: String(colYear),
                letter: GOOGLE_SHEET_YEAR_COLUMNS[Number(colYear)] || 'G',
                type: 'currency',
                width: 140,
                editable: true,
                sortable: false,
                headerClassName: colYear === year ? '!text-blue-300 !bg-blue-950/40' : '',
                accessor: (acc) => gridData[acc.name]?.[colYear] ?? '',
              })),
            ];

            return (
              <DataGrid
                className="flex-1 rounded-none border-0"
                rows={accounts}
                getRowId={(acc) => acc.id}
                columns={gridColumns}
                storageKey="cloudbaud-tax-worksheet"
                maxHeight="100%"
                showToolbar={false}
                totalsLabel="Net Annual Calculated Balance"
                policy={{
                  inlineEdit: !isLocked,
                  rowSelection: false,
                  rowDragReorder: false,
                  columnFilters: false,
                  groupBy: false,
                  globalSearch: false,
                  pageSizes: [0],
                  densityOptions: ['compact'],
                  persistView: 'none',
                }}
                onCellEdit={(acc, key, value) => handleSaveEdit(acc.name, Number(String(key).slice(2)), value ?? '')}
                onActiveCellChange={(acc, col, address) => {
                  if (!acc || !col || !String(col.key).startsWith('y_')) return;
                  const colYear = Number(String(col.key).slice(2));
                  setSelectedCell({ rowId: acc.id, rowName: acc.name, colKey: colYear, address });
                  setSelectedCat?.(acc);
                  onSelectAndSwitch?.('worksheet', { categoryId: acc.id, categoryName: acc.name, year: colYear });
                  const matched = findNode(acc);
                  if (matched && setActiveConnectedNode) setActiveConnectedNode(matched.id);
                }}
                onCellHover={(acc) => {
                  const matched = acc ? findNode(acc) : null;
                  setHoveredConnectedNode?.(matched ? matched.id : null);
                }}
                getRowProps={(acc) => {
                  const isRowConnected = (activeNode && activeNode.accountName === acc.name) || (hoveredNode && hoveredNode.accountName === acc.name);
                  return { className: isRowConnected ? 'bg-purple-950/25' : selectedCat?.id === acc.id ? 'bg-blue-950/20' : '' };
                }}
                getCellProps={(acc, col) => {
                  if (!String(col.key).startsWith('y_')) return undefined;
                  const colYear = Number(String(col.key).slice(2));
                  const cellKey = `${acc.name}_${colYear}`;
                  const cellStatus = cellStatuses[cellKey] || cellStatuses[`${acc.id}_${colYear}`];
                  const isFlashing = flashingCells[cellKey] || flashingCells[`${acc.id}_${colYear}`];
                  const rowIdx = accounts.findIndex(a => a.id === acc.id);
                  const cellCoord = getCellAddress(rowIdx, colYear);
                  const namedRow = SUMMARY_TAB_NAMED_RANGES.find(r => r.accountName === acc.name);
                  const namedCell = namedRow ? getNamedCell(namedRow.prefix, colYear) : null;
                  const connected = isNodeCellFor(activeNode, acc, colYear) || isNodeCellFor(hoveredNode, acc, colYear);
                  const node = activeNode || hoveredNode;
                  if (connected) {
                    return {
                      className: 'text-violet-100',
                      style: { background: 'rgba(91,33,182,0.28)', boxShadow: 'inset 0 0 0 2px #6d28d9, 0 0 20px rgba(91,33,182,0.6)' },
                      title: `[${cellCoord}] Connected across 3 Panels: Worksheet ${cellCoord} ↔ Checklist ${node?.checklistNum || '2.1'} W-2 ↔ Form 1040 ${node?.form1040LineLabel || 'Line 1a'}`,
                      badge: (
                        <span className="flex items-center gap-1 bg-purple-950 border border-violet-400 text-violet-200 px-1 rounded text-[10px] font-mono">
                          <Link2 className="size-2 text-violet-300 animate-pulse" />
                          <span className="font-bold">{node?.yearCoords?.[colYear] || node?.cellCoord2022 || cellCoord}</span>
                        </span>
                      ),
                    };
                  }
                  if (isFlashing) {
                    return { className: 'animate-pulse', style: { background: 'rgba(251,191,36,0.4)', boxShadow: 'inset 0 0 0 2px #fcd34d' } };
                  }
                  if (cellStatus === 'ready_cpa') {
                    return {
                      style: { background: 'rgba(245,158,11,0.25)', boxShadow: 'inset 0 0 0 2px #fbbf24' },
                      title: `${acc.name} (${colYear}) [Summary!${cellCoord}] [${namedCell}] • Ready for CPA Review`,
                      badge: (
                        <span className="flex items-center gap-0.5">
                          <span className="text-[10px] font-mono font-bold text-amber-200 bg-amber-950/90 border border-amber-400/70 px-1 rounded-sm">{cellCoord}</span>
                          <span className="size-1.5 rounded-full bg-amber-400 animate-pulse" title="Transferred • Ready for CPA Review" />
                        </span>
                      ),
                    };
                  }
                  return undefined;
                }}
                formulaBarExtra={formulaExtras}
                statusBarExtra={
                  <span>
                    Accounts: <b className="text-white">{accounts.length}</b>
                  </span>
                }
                rowActionsHeader="CPA Thread"
                rowActions={(acc) => {
                  const thread = threads[`th_category_${acc.id}_${year}`];
                  const commentCount = thread?.comments?.length || 0;
                  const status = thread?.status || 'pending';
                  return (
                    <button
                      onClick={() => openReviewPanel?.('worksheet_row', acc.name, `${acc.name} Excel Row`)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold border transition ${
                        status === 'accepted' ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400' :
                        status === 'rejected' ? 'bg-red-500/15 border-red-500/30 text-red-400' :
                        commentCount > 0 ? 'bg-amber-500/15 border-amber-500/30 text-amber-300' :
                        'bg-white/5 border-white/10 text-white/40 hover:text-white hover:bg-white/10'
                      }`}
                      title="Open CPA Review & Annotation Thread"
                    >
                      {status === 'accepted' ? <CheckCircle2 className="size-2.5 text-emerald-400" /> :
                       status === 'rejected' ? <XCircle className="size-2.5 text-red-400" /> :
                       <MessageSquare className="size-2.5 text-blue-400" />}
                      <span>{commentCount > 0 ? `${commentCount} notes` : 'Review'}</span>
                    </button>
                  );
                }}
              />
            );
          })()}
        </div>
      )}
    </div>
  );
}
