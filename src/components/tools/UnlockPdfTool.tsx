import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  Lock,
  Printer,
  Unlock,
} from 'lucide-react';
import { DropZone } from '../DropZone';
import { ToolHeader } from '../ToolHeader';
import { TOOL_MAP } from '../../data/tools';
import {
  inspectPdfSecurity,
  unlockProtectedPdf,
  type PdfSecurityInfo,
} from '../../lib/pdfSecurity';
import { downloadBlob, formatBytes, stripExtension } from '../../lib/formatUtils';
import { printPdfBlob } from '../../lib/printHelper';
import type { RecentFileEntry, ToastType, ToolId } from '../../types';

interface Props {
  onBack: () => void;
  onNavigate: (toolId: ToolId) => void;
  onNotify: (type: ToastType, title: string, description?: string) => void;
  onRecordRecent: (entry: Omit<RecentFileEntry, 'id' | 'timestamp'>) => void;
}

export function UnlockPdfTool({ onBack, onNavigate, onNotify, onRecordRecent }: Props) {
  const tool = TOOL_MAP['unlock-pdf'];

  const [file, setFile] = useState<File | null>(null);
  const [buffer, setBuffer] = useState<ArrayBuffer | null>(null);
  const [securityInfo, setSecurityInfo] = useState<PdfSecurityInfo | null>(null);
  const [checking, setChecking] = useState(false);

  // Kept strictly in transient memory — never stored
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [unlocking, setUnlocking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [unlockedBlob, setUnlockedBlob] = useState<Blob | null>(null);
  const [unlockedPages, setUnlockedPages] = useState(0);
  const [unlockedThumb, setUnlockedThumb] = useState<string | null>(null);

  const clearAll = () => {
    setFile(null);
    setBuffer(null);
    setSecurityInfo(null);
    setPassword('');
    setShowPassword(false);
    setErrorMsg(null);
    setUnlockedBlob(null);
    setUnlockedPages(0);
    setUnlockedThumb(null);
  };

  const handleFiles = async (files: File[]) => {
    const picked = files[0];
    if (!picked) return;
    clearAll();
    setChecking(true);

    try {
      const buf = await picked.arrayBuffer();
      const info = await inspectPdfSecurity(buf);
      setFile(picked);
      setBuffer(buf);
      setSecurityInfo(info);

      if (!info.encrypted) {
        onNotify('info', 'PDF is not locked', 'This document does not require a password.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to inspect this PDF.');
      onNotify('error', 'Failed to inspect PDF', err instanceof Error ? err.message : undefined);
    } finally {
      setChecking(false);
    }
  };

  const handleUnlock = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!buffer || !file) return;
    if (!password) {
      setErrorMsg('Please enter the existing PDF password.');
      return;
    }

    setErrorMsg(null);
    setUnlocking(true);
    try {
      const result = await unlockProtectedPdf(buffer, password);
      setUnlockedBlob(result.blob);
      setUnlockedPages(result.pageCount);
      setUnlockedThumb(result.firstThumbUrl);

      onRecordRecent({
        fileName: `${stripExtension(file.name)}-unlocked.pdf`,
        toolId: 'unlock-pdf',
        toolName: tool.name,
        actionSummary: `Unlocked · ${result.pageCount} page${result.pageCount !== 1 ? 's' : ''}`,
        originalSize: file.size,
        outputSize: result.blob.size,
      });

      onNotify(
        'success',
        'Password removed',
        `Unlocked PDF verified (${result.pageCount} page${result.pageCount !== 1 ? 's' : ''}).`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Incorrect password or unsupported encryption.';
      setErrorMsg(msg);
      onNotify('error', 'Unlock failed', msg);
    } finally {
      setUnlocking(false);
    }
  };

  const handleDownload = () => {
    if (!unlockedBlob || !file) return;
    const outName = `${stripExtension(file.name)}-unlocked.pdf`;
    downloadBlob(unlockedBlob, outName);
    onNotify('success', 'Unlocked PDF downloaded', `${outName} (${formatBytes(unlockedBlob.size)})`);
  };

  const handlePrint = async () => {
    if (!unlockedBlob) return;
    try {
      await printPdfBlob(unlockedBlob);
    } catch (err) {
      onNotify('error', 'Print failed', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div>
      <ToolHeader
        tool={tool}
        onBack={onBack}
        actions={
          file && (
            <button type="button" onClick={clearAll} className="btn-secondary-3d rounded-xl px-3.5 py-2 text-xs font-semibold">
              Change PDF
            </button>
          )
        }
      />

      {!file ? (
        <div className="space-y-4">
          <DropZone
            accept=".pdf,application/pdf"
            allowedExtensions={['pdf']}
            label="Drop a password-protected PDF to unlock"
            hint="Authorize with the existing password to remove AES-256 or RC4 encryption locally in your browser."
            onFiles={handleFiles}
            onError={(msg) => onNotify('error', 'Upload rejected', msg)}
          />
          {checking && (
            <div className="flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
              Checking PDF encryption...
            </div>
          )}
        </div>
      ) : securityInfo && !securityInfo.encrypted ? (
        <div className="surface-3d rounded-2xl p-6 max-w-2xl">
          <div className="flex items-start gap-3.5">
            <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-3">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  No password detected
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  <strong>{file.name}</strong> ({formatBytes(file.size)}) is not encrypted and already opens without a password.
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => onNavigate('protect-pdf')}
                  className="btn-primary-3d inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold"
                >
                  <Lock className="w-4 h-4" />
                  Add Password to PDF
                </button>
                <button
                  type="button"
                  onClick={clearAll}
                  className="btn-secondary-3d rounded-xl px-4 py-2.5 text-sm font-semibold"
                >
                  Choose Another PDF
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: File Security Card */}
          <div className="lg:col-span-5 space-y-4">
            <div className="surface-3d rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-xl bg-gradient-to-b from-slate-800 to-slate-950 dark:from-blue-600 dark:to-blue-800 text-white flex items-center justify-center shrink-0">
                  {unlockedBlob ? <Unlock className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{file.name}</p>
                  <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {formatBytes(file.size)}
                  </p>
                </div>
              </div>

              <dl className="pt-3 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                <div className="py-2 flex justify-between">
                  <dt className="text-slate-500 dark:text-slate-400">Protection</dt>
                  <dd className="font-mono font-semibold text-slate-900 dark:text-white">
                    {securityInfo?.algorithm ?? 'Encrypted'}
                    {securityInfo?.keyLength ? ` (${securityInfo.keyLength}-bit)` : ''}
                  </dd>
                </div>
                {securityInfo?.version !== undefined && (
                  <div className="py-2 flex justify-between">
                    <dt className="text-slate-500 dark:text-slate-400">PDF Security Handler</dt>
                    <dd className="font-mono font-semibold tabular-nums">
                      V{securityInfo.version} / R{securityInfo.revision}
                    </dd>
                  </div>
                )}
                <div className="py-2 flex justify-between">
                  <dt className="text-slate-500 dark:text-slate-400">Current State</dt>
                  <dd
                    className={`font-semibold ${
                      unlockedBlob
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {unlockedBlob ? 'Unlocked & Verified' : 'Locked'}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          {/* Right: Password Unlock Form / Unlocked Output */}
          <div className="lg:col-span-7">
            {!unlockedBlob ? (
              <form onSubmit={handleUnlock} className="surface-3d rounded-2xl p-6 space-y-5">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Enter Existing Password
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Authorization is required to remove encryption. Your password is never saved or transmitted.
                  </p>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 flex items-start gap-2.5 text-sm text-rose-700 dark:text-rose-300"
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <div>
                  <label htmlFor="unlock-pw" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                    Current PDF Password
                  </label>
                  <div className="relative">
                    <input
                      id="unlock-pw"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setErrorMsg(null);
                      }}
                      placeholder="Enter the password to open this PDF"
                      autoComplete="off"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-3.5 pr-11 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={unlocking || !password}
                  className="btn-primary-3d w-full inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold"
                >
                  {unlocking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Unlock className="w-4 h-4" />}
                  {unlocking ? 'Verifying & Unlocking...' : 'Verify & Remove Password'}
                </button>
              </form>
            ) : (
              <div className="surface-3d rounded-2xl p-6 space-y-5">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                      PDF Successfully Unlocked
                    </h2>
                    <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
                      Password protection has been removed and verified. {unlockedPages} page{unlockedPages !== 1 ? 's' : ''} open freely without a password ({formatBytes(unlockedBlob.size)}).
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800">
                  <div className="w-20 aspect-[3/4] rounded-lg overflow-hidden bg-white border border-slate-200 dark:border-slate-700 shrink-0 flex items-center justify-center">
                    {unlockedThumb ? (
                      <img src={unlockedThumb} alt="Unlocked PDF first page" className="w-full h-full object-contain" />
                    ) : (
                      <FileText className="w-6 h-6 text-slate-400" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {stripExtension(file.name)}-unlocked.pdf
                    </p>
                    <p className="mt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {unlockedPages} page{unlockedPages !== 1 ? 's' : ''} · {formatBytes(unlockedBlob.size)} · Unencrypted
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="btn-primary-3d flex-1 min-w-[180px] inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold"
                  >
                    <Download className="w-4 h-4" />
                    Download Unlocked PDF
                  </button>
                  <button
                    type="button"
                    onClick={handlePrint}
                    className="btn-secondary-3d inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold"
                  >
                    <Printer className="w-4 h-4" />
                    Print
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
