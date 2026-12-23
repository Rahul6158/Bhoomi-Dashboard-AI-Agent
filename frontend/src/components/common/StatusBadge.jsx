export function StatusBadge({ status, activityType }) {
  const s = String(status || 'Pending').trim();
  const norm = s.toLowerCase();
  const act = String(activityType || '').trim();
  const isReEdited = act.toLowerCase().startsWith('re-edited');

  let cls = 'bg-slate-100 text-slate-700 border-slate-200';
  let label = s;
  if (norm === 'resolved') {
    if (isReEdited) {
      cls = 'bg-teal-50 text-teal-800 border-teal-300';
      label = 'Resolved (Re-edited)';
    } else {
      cls = 'bg-emerald-50 text-emerald-700 border-emerald-200';
    }
  } else if (norm === 'in progress') {
    cls = 'bg-amber-50 text-amber-700 border-amber-200';
  } else if (norm === 'on hold') {
    cls = 'bg-orange-50 text-orange-700 border-orange-200';
  } else if (norm === 'pending') {
    cls = 'bg-blue-50 text-blue-700 border-blue-200';
  }

  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${cls}`}>
      {label}
    </span>
  );
}

export function SLABadge({ sla, breached, compliant }) {
  const label = String(sla || 'N/A').trim();
  let cls = 'bg-slate-100 text-slate-700 border-slate-200';

  if (breached || label.toLowerCase().includes('more than 8')) {
    cls = 'bg-red-50 text-red-700 border-red-200';
  } else if (compliant || label.toLowerCase().includes('less than') || label.toLowerCase().includes('to')) {
    cls = 'bg-emerald-50 text-emerald-700 border-emerald-200';
  } else if (label.toLowerCase().includes('progress') || label.toLowerCase().includes('pending')) {
    cls = 'bg-amber-50 text-amber-700 border-amber-200';
  }

  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${cls}`}>
      {label}
    </span>
  );
}
