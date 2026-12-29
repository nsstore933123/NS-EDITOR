import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import { DropZone } from '../DropZone';
import { ToolHeader } from '../ToolHeader';
import { TOOL_MAP } from '../../data/tools';
import {
  destroyPdfDocument,
  loadPdfDocument,
  renderPdfPageToCanvas,
  type PdfDocHandle,
} from '../../lib/pdfEngine';
import {
  inspectPdfSecurity,
  protectPdfAes256,
  verifyPdfAccess,
  type PdfSecurityInfo,
  type ProtectionVerification,
} from '../../lib/pdfSecurity';
import { downloadBlob, formatBytes, stripExtension } from '../../lib/formatUtils';
import type { RecentFileEntry, ToastType, ToolId } from '../../types';

const MIN_PASSWORD_LENGTH = 6;

interface Props {
  onBack: () => void;
  onNavigate: (toolId: ToolId) => void;
  onNotify: (type: ToastType, title: string, description?: string) => void;
  onRecordRecent: (entry: Omit<RecentFileEntry, 'id' | 'timestamp'>) => void;
}

function getPasswordStrength(pw: string): { label: string; score: number; barClass: string } {
  if (pw.length === 0) return { label: '', score: 0, barClass: 'bg-slate-200 dark:bg-slate-700' };
  let score = 0;
  if (pw.length >= MIN_PASSWORD_LENGTH) score++;
  if (pw.length >= 10) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/[0-9]/.test(pw) || /[^A-Za-z0-9]/.test(pw)) score++;
  if (score <= 1) return { label: 'Weak', score: 1, barClass: 'bg-rose-500' };
  if (score === 2) return { label: 'Fair', score: 2, barClass: 'bg-amber-500' };
  if (score === 3) return { label: 'Good', score: 3, barClass: 'bg-blue-500' };
  return { label: 'Strong', score: 4, barClass: 'bg-emerald-500' };
}

export function ProtectPdfTool({ onBack, onNavigate, onNotify, onRecordRecent }: Props) {
  const tool = TOOL_MAP['protect-pdf'];
  const docRef = useRef<PdfDocHandle | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [buffer, setBuffer] = useState<ArrayBuffer | null>(null);
  const [securityInfo, setSecurityInfo] = useState<PdfSecurityInfo | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);

  // Passwords kept strictly in transient React state — never persisted
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  // PDF Permissions
  const [allowPrinting, setAllowPrinting] = useState(true);
  const [allowCopying, setAllowCopying] = useState(false);
  const [allowModifying, setAllowModifying] = useState(false);
  const [allowAnnotating, setAllowAnnotating] = useState(false);

  const [encrypting, setEncrypting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Verified encrypted output
  const [protectedBlob, setProtectedBlob] = useState<Blob | null>(null);
  const [protectedBytes, setProtectedBytes] = useState<Uint8Array | null>(null);
  const [verification, setVerification] = useState<ProtectionVerification | null>(null);

  // Interactive test-reopen box
  const [testPassword, setTestPassword] = useState('');
  const [showTestPassword, setShowTestPassword] = useState(false);
  const [testingAccess, setTestingAccess] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    return () => {
      destroyPdfDocument(docRef.current);
      docRef.current = null;
    };
  }, []);

  const clearAll = async () => {
    await destroyPdfDocument(docRef.current);
    docRef.current = null;
    setFile(null);
    setBuffer(null);
    setSecurityInfo(null);
    setPageCount(0);
    setThumbUrl(null);
    setPassword('');
    setConfirmPassword('');
    setErrorMsg(null);
    setProtectedBlob(null);
    setProtectedBytes(null);
    setVerification(null);
    setTestPassword('');
    setTestResult(null);
  };

  const handleFiles = async (files: File[]) => {
    const picked = files[0];
    if (!picked) return;
    await clearAll();
    setLoadingFile(true);

    try {
      const buf = await picked.arrayBuffer();
      const info = await inspectPdfSecurity(buf);
      setFile(picked);
      setBuffer(buf);
      setSecurityInfo(info);

      if (info.encrypted) {
        onNotify(
          'info',
          'PDF is already encrypted',
          `Detected ${info.algorithm ?? 'password'} protection. Use Unlock PDF first.`
        );
        return;
      }

      const doc = await loadPdfDocument(buf);
      docRef.current = doc;
      setPageCount(doc.numPages);

      const { canvas } = await renderPdfPageToCanvas(doc, 1, { maxWidth: 260 });
      setThumbUrl(canvas.toDataURL('image/jpeg', 0.8));
      canvas.width = 0;
      canvas.height = 0;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not inspect this PDF file.');
      onNotify('error', 'Failed to read PDF', err instanceof Error ? err.message : undefined);
    } finally {
      setLoadingFile(false);
    }
  };

  const strength = getPasswordStrength(password);
  const lengthOk = password.length >= MIN_PASSWORD_LENGTH;
  const matchOk = confirmPassword.length > 0 && password === confirmPassword;
  const canEncrypt = Boolean(file && buffer && !securityInfo?.encrypted && lengthOk && matchOk && !encrypting);

  const handleProtect = async () => {
    if (!buffer || !file) return;
    setErrorMsg(null);
    setProtectedBlob(null);
    setProtectedBytes(null);
    setVerification(null);
    setTestResult(null);

    if (password.length < MIN_PASSWORD_LENGTH) {
      setErrorMsg(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match. Please re-enter both fields.');
      return;
    }

    setEncrypting(true);
    try {
      const result = await protectPdfAes256(buffer, password, {
        allowPrinting,
        allowCopying,
        allowModifying,
        allowAnnotating,
      });

      setProtectedBlob(result.blob);
      setProtectedBytes(result.bytes);
      setVerification(result.verification);

      onRecordRecent({
        fileName: `${stripExtension(file.name)}-protected.pdf`,
        toolId: 'protect-pdf',
        toolName: tool.name,
        actionSummary: `AES-256 · ${result.verification.pageCount} page${result.verification.pageCount !== 1 ? 's' : ''}`,
        originalSize: file.size,
        outputSize: result.blob.size,
      });

      onNotify(
        'success',
        'PDF encrypted & verified',
        `Protected with ${result.verification.algorithm} (${result.verification.keyLength ?? 256}-bit).`
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'PDF encryption failed. Please try again.';
      setErrorMsg(message);
      onNotify('error', 'Encryption failed', message);
    } finally {
      setEncrypting(false);
    }
  };

  const handleDownload = () => {
    if (!protectedBlob || !file) return;
    const outName = `${stripExtension(file.name)}-protected.pdf`;
    downloadBlob(protectedBlob, outName);
    onNotify('success', 'Protected PDF downloaded', `${outName} (${formatBytes(protectedBlob.size)})`);
  };

  const handleTestReopen = async () => {
    if (!protectedBytes) return;
    if (!testPassword) {
      setTestResult({ ok: false, message: 'Enter a password to test opening the protected PDF.' });
      return;
    }
    setTestingAccess(true);
    try {
      const res = await verifyPdfAccess(protectedBytes, testPassword);
      if (res.valid) {
        setTestResult({
          ok: true,
          message: `Access granted — PDF reopened cleanly (${res.pageCount} page${res.pageCount !== 1 ? 's' : ''}).`,
        });
      } else {
        setTestResult({
          ok: false,
          message: res.reason || 'Access denied — incorrect password.',
        });
      }
    } finally {
      setTestingAccess(false);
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
            label="Drop a PDF to protect with AES-256"
            hint="Encrypts your document completely offline in your browser and verifies password access before download. Passwords are never saved."
            onFiles={handleFiles}
            onError={(msg) => onNotify('error', 'Upload rejected', msg)}
          />
          {loadingFile && (
            <div className="flex items-center justify-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
              Inspecting PDF security...
            </div>
          )}
        </div>
      ) : securityInfo?.encrypted ? (
        <div className="surface-3d rounded-2xl p-6 max-w-2xl">
          <div className="flex items-start gap-3.5">
            <AlertTriangle className="w-6 h-6 text-amber-500 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-3">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  This PDF is already password-protected
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  <strong>{file.name}</strong> is already encrypted using{' '}
                  <span className="font-mono font-semibold">{securityInfo.algorithm ?? 'password protection'}</span>
                  {securityInfo.keyLength ? ` (${securityInfo.keyLength}-bit)` : ''}. Remove the existing password first before applying a new one.
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => onNavigate('unlock-pdf')}
                  className="btn-primary-3d inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold"
                >
                  <Unlock className="w-4 h-4" />
                  Open Remove PDF Password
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
          {/* Left: Document info & verification summary */}
          <div className="lg:col-span-5 space-y-4">
            <div className="surface-3d rounded-2xl p-5">
              <div className="flex items-center gap-4">
                <div className="w-20 aspect-[3/4] rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0 flex items-center justify-center">
                  {thumbUrl ? (
                    <img src={thumbUrl} alt="First page preview" className="w-full h-full object-contain bg-white" />
                  ) : (
                    <FileText className="w-7 h-7 text-slate-400" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{file.name}</p>
                  <p className="mt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {pageCount} page{pageCount !== 1 ? 's' : ''} · {formatBytes(file.size)}
                  </p>
                  <p className="mt-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                    Status: Currently unencrypted
                  </p>
                </div>
              </div>
            </div>

            {verification && protectedBlob && (
              <div className="surface-3d rounded-2xl p-5 space-y-4">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      Encryption Verified
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                      Output file was reopened and verified before enabling download.
                    </p>
                  </div>
                </div>

                <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  <div className="py-2 flex justify-between">
                    <dt className="text-slate-500 dark:text-slate-400">Encryption Standard</dt>
                    <dd className="font-mono font-semibold text-slate-900 dark:text-white">
                      {verification.algorithm} (V{verification.version}/R{verification.revision})
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between">
                    <dt className="text-slate-500 dark:text-slate-400">Key Strength</dt>
                    <dd className="font-mono font-semibold tabular-nums">{verification.keyLength ?? 256}-bit</dd>
                  </div>
                  <div className="py-2 flex justify-between">
                    <dt className="text-slate-500 dark:text-slate-400">Blocked Without Password</dt>
                    <dd className="font-semibold text-emerald-600 dark:text-emerald-400">Confirmed</dd>
                  </div>
                  <div className="py-2 flex justify-between">
                    <dt className="text-slate-500 dark:text-slate-400">Pages Preserved</dt>
                    <dd className="font-mono font-semibold tabular-nums">{verification.pageCount}</dd>
                  </div>
                  <div className="py-2 flex justify-between">
                    <dt className="text-slate-500 dark:text-slate-400">Protected File Size</dt>
                    <dd className="font-mono font-semibold tabular-nums">{formatBytes(protectedBlob.size)}</dd>
                  </div>
                </dl>

                <button
                  type="button"
                  onClick={handleDownload}
                  className="btn-primary-3d w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold"
                >
                  <Download className="w-4 h-4" />
                  Download Protected PDF
                </button>

                {/* Interactive reopen tester */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                    Test Protected PDF Access
                  </p>
                  <div className="flex gap-2">
                    <div className="relative flex-1 min-w-0">
                      <input
                        type={showTestPassword ? 'text' : 'password'}
                        value={testPassword}
                        onChange={(e) => {
                          setTestPassword(e.target.value);
                          setTestResult(null);
                        }}
                        placeholder="Type password to verify..."
                        autoComplete="off"
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-3 pr-9 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowTestPassword((s) => !s)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        aria-label={showTestPassword ? 'Hide test password' : 'Show test password'}
                      >
                        {showTestPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={testingAccess}
                      onClick={handleTestReopen}
                      className="btn-secondary-3d rounded-xl px-3 py-2 text-xs font-semibold whitespace-nowrap"
                    >
                      {testingAccess ? 'Testing...' : 'Verify'}
                    </button>
                  </div>
                  {testResult && (
                    <p
                      className={`text-xs flex items-start gap-1.5 ${
                        testResult.ok
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {testResult.ok ? (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      )}
                      <span>{testResult.message}</span>
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Right: Password & Permissions Form */}
          <div className="lg:col-span-7">
            <div className="surface-3d rounded-2xl p-6 space-y-5">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Set Encryption Password
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Minimum {MIN_PASSWORD_LENGTH} characters. Passwords are processed in memory and never stored.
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

              <div className="space-y-4">
                <div>
                  <label htmlFor="protect-pw" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                    New Password
                  </label>
                  <div className="relative">
                    <input
                      id="protect-pw"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setErrorMsg(null);
                      }}
                      placeholder={`Enter at least ${MIN_PASSWORD_LENGTH} characters`}
                      autoComplete="new-password"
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

                  {password.length > 0 && (
                    <div className="mt-2 space-y-1">
                      <div className="grid grid-cols-4 gap-1.5">
                        {[1, 2, 3, 4].map((step) => (
                          <div
                            key={step}
                            className={`h-1.5 rounded-full transition-colors ${
                              step <= strength.score ? strength.barClass : 'bg-slate-200 dark:bg-slate-700'
                            }`}
                          />
                        ))}
                      </div>
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-500 dark:text-slate-400">
                          {lengthOk
                            ? `Length ok (${password.length} chars)`
                            : `Add ${MIN_PASSWORD_LENGTH - password.length} more character${MIN_PASSWORD_LENGTH - password.length !== 1 ? 's' : ''}`}
                        </span>
                        <span className="font-semibold text-slate-700 dark:text-slate-300">{strength.label}</span>
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <label htmlFor="protect-pw-confirm" className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                    Confirm Password
                  </label>
                  <div className="relative">
                    <input
                      id="protect-pw-confirm"
                      type={showConfirm ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        setErrorMsg(null);
                      }}
                      placeholder="Re-enter your password"
                      autoComplete="new-password"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-3.5 pr-11 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      aria-label={showConfirm ? 'Hide confirmation password' : 'Show confirmation password'}
                    >
                      {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {confirmPassword.length > 0 && !matchOk && (
                    <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">Passwords do not match.</p>
                  )}
                  {matchOk && (
                    <p className="mt-1.5 text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Passwords match
                    </p>
                  )}
                </div>
              </div>

              {/* Optional Document Permissions */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Document Permissions
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <PermissionCheckbox
                    label="Allow Printing"
                    checked={allowPrinting}
                    onChange={setAllowPrinting}
                  />
                  <PermissionCheckbox
                    label="Allow Copying Text"
                    checked={allowCopying}
                    onChange={setAllowCopying}
                  />
                  <PermissionCheckbox
                    label="Allow Modifying Pages"
                    checked={allowModifying}
                    onChange={setAllowModifying}
                  />
                  <PermissionCheckbox
                    label="Allow Annotations & Forms"
                    checked={allowAnnotating}
                    onChange={setAllowAnnotating}
                  />
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  disabled={!canEncrypt}
                  onClick={handleProtect}
                  className="btn-primary-3d w-full inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold"
                >
                  {encrypting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
                  {encrypting ? 'Encrypting & Verifying AES-256...' : 'Protect PDF with AES-256'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function PermissionCheckbox({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer select-none">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="w-4 h-4 accent-blue-600 rounded"
      />
      <span>{label}</span>
    </label>
  );
}
