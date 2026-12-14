import { CheckCircle2, Clock, FileSearch, AlertCircle, Send } from 'lucide-react';
import type { PriorityLevel, StoredSubmissionType, SubmissionStatus } from '@/src/lib/schema';
import { SUBMISSION_TYPE_LABELS } from '@/src/lib/schema';

export function StatusLabel({ status }: { status: SubmissionStatus }) {
  switch (status) {
    case 'Menunggu Telaah':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          Menunggu Telaah
        </span>
      );
    case 'Dalam Proses':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-800 whitespace-nowrap">
          <FileSearch className="w-3.5 h-3.5 shrink-0" />
          Dalam Proses
        </span>
      );
    case 'Ditindaklanjuti':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0B2B5C] whitespace-nowrap">
          <Send className="w-3.5 h-3.5 shrink-0" />
          Ditindaklanjuti
        </span>
      );
    case 'Selesai':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          Selesai
        </span>
      );
  }
}

export function PriorityText({ priority }: { priority: PriorityLevel }) {
  if (priority === 'Mendesak') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 whitespace-nowrap">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
        Mendesak
      </span>
    );
  }
  if (priority === 'Penting') {
    return (
      <span className="text-xs font-semibold text-amber-800 whitespace-nowrap">Penting</span>
    );
  }
  return <span className="text-xs font-medium text-slate-600 whitespace-nowrap">Normal</span>;
}

export function TypeText({ type }: { type: StoredSubmissionType }) {
  return (
    <span className="text-xs font-semibold text-slate-800 whitespace-nowrap">
      {SUBMISSION_TYPE_LABELS[type] || 'Saran & Masukan'}
    </span>
  );
}
