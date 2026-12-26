/**
 * microHighlight.js
 * Lightweight, O(N) tail-matching & event bus for synchronizing Civit's live speech/actions
 * with micro-highlights on dashboard charts, KPI cards, drilldown modals, and table rows.
 */

const KPI_TERMS = [
  { key: 'total', terms: ['total applications', 'total files'] },
  { key: 'completed', terms: ['completed', 'resolved'] },
  { key: 'in_progress', terms: ['in progress'] },
  { key: 'pending', terms: ['pending'] },
  { key: 'sla', terms: ['sla compliance', 'on time'] },
];

export function buildHighlightCandidates(context) {
  const seen = new Set();
  const list = [];

  const push = (key, kind, matchText = key) => {
    const k = String(key || '').trim();
    const m = String(matchText || '').trim().toLowerCase();
    if (!k || !m || m.length < 2 || m === 'all') return;
    const id = `${kind}:${m}`;
    if (seen.has(id)) return;
    seen.add(id);
    list.push({ key: k, kind, lower: m });
  };

  const visRecs = context?.visible_metrics?.visible_records;
  if (Array.isArray(visRecs)) {
    for (const r of visRecs) {
      if (r.fileNo) push(r.fileNo, 'row');
      if (r.recordId) push(r.recordId, 'row');
      if (r.ticketNo && String(r.ticketNo).length >= 3) push(r.ticketNo, 'row');
    }
  }

  const avail = context?.available_filters || {};
  const addList = (arr, kind) => {
    if (!Array.isArray(arr)) return;
    for (const item of arr) push(item, kind);
  };
  addList(avail.supported_by, 'employee');
  addList(avail.support_reason, 'issue');
  addList(avail.permit_type, 'permit');

  for (const kpi of KPI_TERMS) {
    for (const term of kpi.terms) {
      push(kpi.key, 'kpi', term);
    }
  }

  // Longest-first so specific multi-word issues/file numbers take priority
  list.sort((a, b) => b.lower.length - a.lower.length);
  return list;
}

export function findMicroHighlightInTail(text, candidates) {
  if (!text || !Array.isArray(candidates) || candidates.length === 0) return null;
  const tail = String(text).slice(-140).toLowerCase();
  let best = null;
  let bestPos = -1;

  for (const cand of candidates) {
    const pos = tail.lastIndexOf(cand.lower);
    if (pos !== -1 && (pos > bestPos || (pos === bestPos && cand.lower.length > (best?.lower?.length || 0)))) {
      bestPos = pos;
      best = cand;
    }
  }
  return best ? { key: best.key, kind: best.kind } : null;
}

export function emitMicroHighlight(detail) {
  if (!detail?.key) return;
  window.dispatchEvent(new CustomEvent('bhoomi:micro-highlight', { detail }));
}

export function clearMicroHighlight() {
  window.dispatchEvent(new CustomEvent('bhoomi:micro-highlight-clear'));
}

export function matchesHighlight(activeKey, ...values) {
  if (!activeKey) return false;
  const target = String(activeKey).trim().toLowerCase();
  if (!target) return false;
  return values.some((v) => {
    const s = String(v ?? '').trim().toLowerCase();
    return s && (s === target || s.includes(target) || target.includes(s));
  });
}

export function scrollActiveHighlightIntoView() {
  requestAnimationFrame(() => {
    const el = document.querySelector('[data-highlight-active="true"]');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  });
}
