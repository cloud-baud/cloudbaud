import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getTaxChecklistState, saveTaxChecklistState } from '../api/taxService';
import {
    TAXPAYER_ANNUAL_SECTIONS,
    TAXPAYER_PERMANENT_SECTION,
    WORKFLOW_STATUS,
    WORKFLOW_STATUS_ORDER,
    normalizeWorkflowStatus,
} from '../data/taxChecklistsModel';

const SYNC_EVENT = 'cloudbaud_tax_checklists_updated';
const PERM_STORAGE_KEY = 'tax_checklist_permanent_profile';
const annualStorageKey = (yr) => `tax_checklist_${yr}`;
const notesStorageKey = (yr) => `tax_checklist_notes_${yr}`;

export function normalizeChecklistStatusMap(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out = {};
    for (const [k, v] of Object.entries(raw)) {
        const norm = normalizeWorkflowStatus(v);
        if (norm !== WORKFLOW_STATUS.MISSING) out[k] = norm;
    }
    return out;
}

export function normalizeNotesMap(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out = {};
    for (const [k, v] of Object.entries(raw)) {
        if (typeof v === 'string' && v.trim()) out[k] = v;
        else if (v && typeof v === 'object' && typeof v.note === 'string' && v.note.trim()) {
            out[k] = v.note;
        }
    }
    return out;
}

function readJsonStorage(key) {
    try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

function writeJsonStorage(key, val) {
    try {
        localStorage.setItem(key, JSON.stringify(val));
    } catch {
        // Ignore storage quota errors
    }
}

export function useTaxChecklists(year) {
    const activeYear = String(year || 2022);
    const [permState, setPermState] = useState(() => normalizeChecklistStatusMap(readJsonStorage(PERM_STORAGE_KEY)));
    const [annualState, setAnnualState] = useState(() =>
        normalizeChecklistStatusMap(readJsonStorage(annualStorageKey(activeYear)))
    );
    const [notesMap, setNotesMap] = useState(() => normalizeNotesMap(readJsonStorage(notesStorageKey(activeYear))));
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    const instanceIdRef = useRef(`tc_${Math.random().toString(36).slice(2, 9)}`);
    const stateRef = useRef({ permState, annualState, notesMap });
    stateRef.current = { permState, annualState, notesMap };
    const saveTimerRef = useRef(null);

    useEffect(() => {
        let cancelled = false;
        const localPerm = normalizeChecklistStatusMap(readJsonStorage(PERM_STORAGE_KEY));
        const localAnnual = normalizeChecklistStatusMap(readJsonStorage(annualStorageKey(activeYear)));
        const localNotes = normalizeNotesMap(readJsonStorage(notesStorageKey(activeYear)));

        setPermState(localPerm);
        setAnnualState(localAnnual);
        setNotesMap(localNotes);
        setLoading(true);

        getTaxChecklistState(activeYear)
            .then((remote) => {
                if (cancelled || !remote) return;
                if (remote.permState && Object.keys(remote.permState).length > 0) {
                    const nextPerm = normalizeChecklistStatusMap(remote.permState);
                    setPermState(nextPerm);
                    writeJsonStorage(PERM_STORAGE_KEY, nextPerm);
                }
                if (remote.annualState && Object.keys(remote.annualState).length > 0) {
                    const nextAnnual = normalizeChecklistStatusMap(remote.annualState);
                    setAnnualState(nextAnnual);
                    writeJsonStorage(annualStorageKey(activeYear), nextAnnual);
                }
                if (remote.cpaState && Object.keys(remote.cpaState).length > 0) {
                    const nextNotes = normalizeNotesMap(remote.cpaState);
                    setNotesMap(nextNotes);
                    writeJsonStorage(notesStorageKey(activeYear), nextNotes);
                }
            })
            .catch(() => {})
            .finally(() => {
                if (!cancelled) setLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, [activeYear]);

    useEffect(() => {
        const handler = (e) => {
            const detail = e?.detail;
            if (!detail || detail.source === instanceIdRef.current) return;
            if (detail.permState) setPermState(detail.permState);
            if (String(detail.year) === activeYear) {
                if (detail.annualState) setAnnualState(detail.annualState);
                if (detail.notesMap) setNotesMap(detail.notesMap);
            }
        };
        window.addEventListener(SYNC_EVENT, handler);
        return () => window.removeEventListener(SYNC_EVENT, handler);
    }, [activeYear]);

    const broadcastAndPersist = useCallback(
        (nextPerm, nextAnnual, nextNotes, { immediate = false } = {}) => {
            writeJsonStorage(PERM_STORAGE_KEY, nextPerm);
            writeJsonStorage(annualStorageKey(activeYear), nextAnnual);
            writeJsonStorage(notesStorageKey(activeYear), nextNotes);

            try {
                window.dispatchEvent(
                    new CustomEvent(SYNC_EVENT, {
                        detail: {
                            source: instanceIdRef.current,
                            year: activeYear,
                            permState: nextPerm,
                            annualState: nextAnnual,
                            notesMap: nextNotes,
                        },
                    })
                );
            } catch {
                // Ignore CustomEvent errors
            }

            if (saveTimerRef.current) {
                clearTimeout(saveTimerRef.current);
                saveTimerRef.current = null;
            }

            const flush = async () => {
                setSaving(true);
                try {
                    await saveTaxChecklistState(activeYear, {
                        permState: nextPerm,
                        annualState: nextAnnual,
                        cpaState: nextNotes,
                    });
                } catch (err) {
                    console.debug('Finance checklist state sync skipped:', err);
                } finally {
                    setSaving(false);
                }
            };

            if (immediate) {
                void flush();
            } else {
                saveTimerRef.current = setTimeout(() => {
                    void flush();
                }, 350);
            }
        },
        [activeYear]
    );

    const setItemStatus = useCallback(
        (itemId, status, { isPermanent = false } = {}) => {
            const { permState: curPerm, annualState: curAnnual, notesMap: curNotes } = stateRef.current;
            const nextStatus = normalizeWorkflowStatus(status);

            if (isPermanent) {
                const nextPerm = { ...curPerm };
                if (nextStatus === WORKFLOW_STATUS.MISSING) delete nextPerm[itemId];
                else nextPerm[itemId] = nextStatus;
                setPermState(nextPerm);
                broadcastAndPersist(nextPerm, curAnnual, curNotes, { immediate: true });
            } else {
                const nextAnnual = { ...curAnnual };
                if (nextStatus === WORKFLOW_STATUS.MISSING) delete nextAnnual[itemId];
                else nextAnnual[itemId] = nextStatus;
                setAnnualState(nextAnnual);
                broadcastAndPersist(curPerm, nextAnnual, curNotes, { immediate: true });
            }
        },
        [broadcastAndPersist]
    );

    const toggleItemCheck = useCallback(
        (itemId, { isPermanent = false } = {}) => {
            const { permState: curPerm, annualState: curAnnual } = stateRef.current;
            const cur = normalizeWorkflowStatus(isPermanent ? curPerm[itemId] : curAnnual[itemId]);
            const nextStatus = cur === WORKFLOW_STATUS.MISSING ? WORKFLOW_STATUS.READY_FOR_CPA : WORKFLOW_STATUS.MISSING;
            setItemStatus(itemId, nextStatus, { isPermanent });
        },
        [setItemStatus]
    );

    const cycleItemStatus = useCallback(
        (itemId, { isPermanent = false } = {}) => {
            const { permState: curPerm, annualState: curAnnual } = stateRef.current;
            const cur = normalizeWorkflowStatus(isPermanent ? curPerm[itemId] : curAnnual[itemId]);
            const idx = WORKFLOW_STATUS_ORDER.indexOf(cur);
            const nextStatus = WORKFLOW_STATUS_ORDER[(idx + 1) % WORKFLOW_STATUS_ORDER.length];
            setItemStatus(itemId, nextStatus, { isPermanent });
        },
        [setItemStatus]
    );

    const setItemNote = useCallback(
        (itemId, note, { immediate = true } = {}) => {
            const { permState: curPerm, annualState: curAnnual, notesMap: curNotes } = stateRef.current;
            const clean = String(note ?? '');
            const nextNotes = { ...curNotes };
            if (!clean.trim()) delete nextNotes[itemId];
            else nextNotes[itemId] = clean;
            setNotesMap(nextNotes);
            broadcastAndPersist(curPerm, curAnnual, nextNotes, { immediate });
        },
        [broadcastAndPersist]
    );

    const resetYearChecklists = useCallback(() => {
        const { permState: curPerm } = stateRef.current;
        const nextAnnual = {};
        const nextNotes = {};
        setAnnualState(nextAnnual);
        setNotesMap(nextNotes);
        broadcastAndPersist(curPerm, nextAnnual, nextNotes, { immediate: true });
    }, [broadcastAndPersist]);

    const getItemStatus = useCallback(
        (itemId, isPermanent = false) =>
            normalizeWorkflowStatus(isPermanent ? permState[itemId] : annualState[itemId]),
        [permState, annualState]
    );

    const stats = useMemo(() => {
        let total = 0;
        let missing = 0;
        let readyForCpa = 0;
        let enteredByCpa = 0;
        let reconciled = 0;

        const tally = (status) => {
            total += 1;
            if (status === WORKFLOW_STATUS.RECONCILED) reconciled += 1;
            else if (status === WORKFLOW_STATUS.ENTERED_BY_CPA) enteredByCpa += 1;
            else if (status === WORKFLOW_STATUS.READY_FOR_CPA) readyForCpa += 1;
            else missing += 1;
        };

        for (const item of TAXPAYER_PERMANENT_SECTION.items) {
            tally(normalizeWorkflowStatus(permState[item.id]));
        }
        for (const sec of TAXPAYER_ANNUAL_SECTIONS) {
            for (const item of sec.items) {
                tally(normalizeWorkflowStatus(annualState[item.id]));
            }
        }

        const completed = readyForCpa + enteredByCpa + reconciled;
        return {
            total,
            missing,
            readyForCpa,
            enteredByCpa,
            reconciled,
            taxpayerPending: missing,
            withCpa: readyForCpa + enteredByCpa,
            completed,
            percent: total > 0 ? Math.round((completed / total) * 100) : 0,
        };
    }, [permState, annualState]);

    return {
        permState,
        annualState,
        notesMap,
        loading,
        saving,
        getItemStatus,
        setItemStatus,
        toggleItemCheck,
        cycleItemStatus,
        setItemNote,
        resetYearChecklists,
        stats,
        // Backward-compatible aliases
        setTaxpayerItemStatus: setItemStatus,
        toggleTaxpayerItem: toggleItemCheck,
        taxpayerStats: stats,
    };
}
