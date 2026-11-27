import React, { useState, useEffect, useMemo } from 'react';
import * as XLSX from 'xlsx';
import { cn } from '@/shared/lib/utils';
import { AlertCircle, RefreshCw, Table2 } from 'lucide-react';
import { DataGrid } from 'synolic.core/blueprints';

/**
 * SpreadsheetPreview — renders .xlsx / .xls / .csv files through the Synolic DataGrid
 * (policy blueprint.data_grid, factory.components_from_synolic_only).
 * Fetches the file from the given URL, parses it client-side with SheetJS,
 * and shows the selected sheet with Excel-style sorting, search, filters and CSV export.
 */
const SpreadsheetPreview = ({ url, name, className }) => {
    const [data, setData] = useState(null);       // { headers: [], rows: [][] }
    const [sheetNames, setSheetNames] = useState([]);
    const [activeSheet, setActiveSheet] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        if (!url) return;
        setLoading(true);
        setError(null);

        const fetchAndParse = async () => {
            try {
                const response = await fetch(url);
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                const buffer = await response.arrayBuffer();
                const workbook = XLSX.read(buffer, { type: 'array' });
                setSheetNames(workbook.SheetNames);
                parseSheet(workbook, 0);
            } catch (err) {
                console.error('Spreadsheet parse error:', err);
                setError(err.message);
                setLoading(false);
            }
        };

        fetchAndParse();
    }, [url]);

    const parseSheet = (workbook, sheetIndex) => {
        const sheetName = workbook.SheetNames[sheetIndex];
        const sheet = workbook.Sheets[sheetName];
        const jsonData = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });

        if (jsonData.length === 0) {
            setData({ headers: [], rows: [] });
        } else {
            setData({
                headers: jsonData[0] || [],
                rows: jsonData.slice(1)
            });
        }
        setActiveSheet(sheetIndex);
        setLoading(false);
    };

    const handleSheetChange = (index) => {
        setLoading(true);
        fetch(url)
            .then(r => r.arrayBuffer())
            .then(buffer => {
                const workbook = XLSX.read(buffer, { type: 'array' });
                parseSheet(workbook, index);
            })
            .catch(err => {
                setError(err.message);
                setLoading(false);
            });
    };

    // Map sheet rows → DataGrid rows/columns (numeric columns detected from the data).
    const { gridRows, gridColumns } = useMemo(() => {
        if (!data) return { gridRows: [], gridColumns: [] };
        const width = Math.max(data.headers.length, ...data.rows.map(r => r.length), 0);
        const gridColumns = Array.from({ length: width }, (_, ci) => {
            const values = data.rows.map(r => r[ci]).filter(v => v !== '' && v !== null && v !== undefined);
            const numericCol = values.length > 0 && values.every(v => typeof v === 'number');
            return {
                key: `c${ci}`,
                header: String(data.headers[ci] || `Col ${ci + 1}`),
                type: numericCol ? 'number' : 'text',
                width: 150,
            };
        });
        const gridRows = data.rows.map((row, ri) => {
            const obj = { __id: String(ri) };
            for (let ci = 0; ci < width; ci++) obj[`c${ci}`] = row[ci] ?? '';
            return obj;
        });
        return { gridRows, gridColumns };
    }, [data]);

    if (loading) {
        return (
            <div className={cn("flex-1 flex items-center justify-center bg-[#070b14]", className)}>
                <div className="text-center space-y-3">
                    <RefreshCw className="size-8 text-green-500 animate-spin mx-auto" />
                    <p className="text-sm text-slate-400">Loading spreadsheet…</p>
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className={cn("flex-1 flex items-center justify-center bg-[#070b14]", className)}>
                <div className="text-center space-y-3 max-w-xs">
                    <AlertCircle className="size-8 text-red-500 mx-auto" />
                    <p className="text-sm text-red-400 font-medium">Failed to load spreadsheet</p>
                    <p className="text-xs text-slate-500">{error}</p>
                </div>
            </div>
        );
    }

    if (!data) return null;

    return (
        <div className={cn("flex flex-col h-full bg-[#070b14]", className)}>
            {/* Sheet Tabs (if multiple sheets) */}
            {sheetNames.length > 1 && (
                <div className="flex items-center gap-0.5 px-2 py-1 bg-[#090d18] border-b border-white/10 overflow-x-auto shrink-0">
                    {sheetNames.map((sheet, i) => (
                        <button
                            key={i}
                            onClick={() => handleSheetChange(i)}
                            className={cn(
                                "px-3 py-1 text-xs font-medium rounded-t transition-all whitespace-nowrap",
                                i === activeSheet
                                    ? "bg-[#141e33] text-green-400 border-t-2 border-green-400"
                                    : "text-slate-400 hover:text-white hover:bg-white/10"
                            )}
                        >
                            {sheet}
                        </button>
                    ))}
                </div>
            )}

            <DataGrid
                className="flex-1 rounded-none border-0"
                rows={gridRows}
                columns={gridColumns}
                getRowId={(r) => r.__id}
                maxHeight="100%"
                csvFilename={`${(name || 'sheet').replace(/\.[^.]+$/, '')}.csv`}
                policy={{ rowSelection: false, rowDragReorder: false, inlineEdit: false, totalsRow: false, persistView: 'none', pageSizes: [100, 250, 0] }}
                toolbarExtra={
                    <span className="flex items-center gap-1.5 text-[11px] text-green-300">
                        <Table2 className="size-3.5 text-green-400" />
                        {data.rows.length} rows × {data.headers.length} columns
                        <span className="text-white/40 font-mono truncate max-w-[200px]">{name}</span>
                    </span>
                }
            />
        </div>
    );
};

export default SpreadsheetPreview;
