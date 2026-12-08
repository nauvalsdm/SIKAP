import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  isQuotaError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      isQuotaError: false,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const raw = error.message || 'Terjadi kesalahan pada aplikasi.';
    let parsedMessage = raw;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.error === 'string') {
        parsedMessage = parsed.error;
      }
    } catch {
      // Plain error string
    }
    const isQuotaError = parsedMessage.toLowerCase().includes('quota exceeded');
    return {
      hasError: true,
      errorMessage: parsedMessage,
      isQuotaError,
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-8">
            <div className="flex items-start gap-4">
              <div className="p-2.5 rounded-lg bg-red-50 text-red-700 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-3">
                <h1 className="font-display text-lg font-semibold text-slate-900">
                  {this.state.isQuotaError
                    ? 'Kuota Harian Basis Data Tercapai'
                    : 'Gangguan Akses Layanan'}
                </h1>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {this.state.isQuotaError
                    ? 'Batas pembacaan atau penulisan harian Firestore telah tercapai. Kuota akan direset otomatis pada hari berikutnya.'
                    : 'Permintaan tidak dapat diproses karena keterbatasan hak akses atau gangguan koneksi.'}
                </p>
                <p className="font-mono text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3 break-words">
                  {this.state.errorMessage}
                </p>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0B2B5C] rounded-lg hover:bg-[#092249] transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-4 h-4" />
                  Muat Ulang Halaman
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
