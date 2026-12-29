'use client';

import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  X,
  Download,
  ExternalLink,
  ZoomIn,
  ZoomOut,
  RotateCw,
  FileText,
  Image as ImageIcon,
  AlertCircle,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import {
  fetchProtectedDocument,
  triggerDocumentDownload,
  type FetchedDocumentAsset,
} from '@/lib/documentAccess';

export interface DocumentPreviewRequest {
  url: string;
  title: string;
  subtitle?: string;
}

export interface DocumentViewerModalProps {
  request: DocumentPreviewRequest | null;
  onClose: () => void;
}

/**
 * Professional in-app modal previewer for KYC verification PDFs and images.
 * Fetches protected documents via authenticated blob URLs with MIME normalization,
 * inline PDF rendering (with new-tab and download fallbacks for mobile browsers),
 * and zoom/rotation controls for identity document inspection.
 */
export function DocumentViewerModal({ request, onClose }: DocumentViewerModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asset, setAsset] = useState<FetchedDocumentAsset | null>(null);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const activeAssetRef = useRef<FetchedDocumentAsset | null>(null);

  const loadDocument = useCallback(async (url: string) => {
    setLoading(true);
    setError(null);
    setZoom(1);
    setRotation(0);

    if (activeAssetRef.current) {
      activeAssetRef.current.revoke();
      activeAssetRef.current = null;
      setAsset(null);
    }

    try {
      const fetched = await fetchProtectedDocument(url);
      activeAssetRef.current = fetched;
      setAsset(fetched);
    } catch (err: any) {
      setError(err?.message || 'Unable to load the verification document.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!request?.url) {
      if (activeAssetRef.current) {
        activeAssetRef.current.revoke();
        activeAssetRef.current = null;
      }
      setAsset(null);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      setZoom(1);
      setRotation(0);

      if (activeAssetRef.current) {
        activeAssetRef.current.revoke();
        activeAssetRef.current = null;
        setAsset(null);
      }

      try {
        const fetched = await fetchProtectedDocument(request.url);
        if (cancelled) {
          fetched.revoke();
          return;
        }
        activeAssetRef.current = fetched;
        setAsset(fetched);
      } catch (err: any) {
        if (!cancelled) {
          setError(err?.message || 'Unable to load the verification document.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [request?.url]);

  useEffect(() => {
    return () => {
      if (activeAssetRef.current) {
        activeAssetRef.current.revoke();
        activeAssetRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!request) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [request, onClose]);

  if (!request) return null;

  const openInTab = () => {
    if (!asset?.objectUrl) return;
    window.open(asset.objectUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={request.title}
      onClick={onClose}
      className="fixed inset-0 z-[70] flex items-center justify-center p-2 sm:p-5 bg-black/75 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[92vh] flex flex-col rounded-2xl sm:rounded-3xl bg-white dark:bg-[#0A1A12] border border-[#DCEAE0] dark:border-[#1E4130] shadow-2xl overflow-hidden"
      >
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-gray-200 dark:border-white/10 bg-[#F8FBF9] dark:bg-[#0D2118]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center text-emerald-700 dark:text-emerald-300 shrink-0">
              {asset?.isPdf ? (
                <FileText className="w-4 h-4" />
              ) : (
                <ImageIcon className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-extrabold text-[#11261D] dark:text-[#E8F5EF] truncate">
                  {request.title}
                </h3>
                {asset && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 shrink-0">
                    {asset.isPdf ? 'PDF' : asset.isImage ? 'IMAGE' : 'FILE'}
                  </span>
                )}
              </div>
              {request.subtitle && (
                <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                  {request.subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {asset?.isImage && (
              <div className="inline-flex items-center gap-1 mr-1 px-1.5 py-1 rounded-xl bg-white dark:bg-[#12281E] border border-gray-200 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                  aria-label="Zoom out"
                  title="Zoom out"
                  className="p-1.5 rounded-lg text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/10 cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  title="Reset zoom"
                  className="px-1.5 text-[11px] font-bold text-[#11261D] dark:text-[#E8F5EF] cursor-pointer"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                  aria-label="Zoom in"
                  title="Zoom in"
                  className="p-1.5 rounded-lg text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/10 cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  aria-label="Rotate image 90 degrees"
                  title="Rotate 90°"
                  className="p-1.5 rounded-lg text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/10 cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {asset && (
              <>
                <button
                  type="button"
                  onClick={() => triggerDocumentDownload(asset)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white dark:bg-[#12281E] border border-gray-200 dark:border-white/10 text-[#11261D] dark:text-[#E8F5EF] hover:border-emerald-500 transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="hidden sm:inline">Download</span>
                </button>
                <button
                  type="button"
                  onClick={openInTab}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Open Tab</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close document preview"
              className="p-2 rounded-xl text-gray-400 hover:text-gray-700 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Preview Stage */}
        <div className="flex-1 min-h-[380px] sm:min-h-[520px] max-h-[76vh] bg-[#EFF5F1] dark:bg-[#06110C] flex flex-col items-center justify-center overflow-auto p-3 sm:p-5">
          {loading && (
            <div className="flex flex-col items-center justify-center gap-3 text-xs font-semibold text-[#517663] dark:text-[#88B8A0]">
              <Loader2 className="w-7 h-7 animate-spin text-emerald-600" />
              <span>Loading encrypted verification document…</span>
            </div>
          )}

          {!loading && error && (
            <div className="max-w-md w-full p-5 rounded-2xl bg-white dark:bg-[#0D2118] border border-rose-200 dark:border-rose-800 shadow-sm text-center space-y-3">
              <div className="w-11 h-11 rounded-full bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-bold text-[#11261D] dark:text-[#E8F5EF]">
                  Unable to display document
                </h4>
                <p className="text-xs text-rose-600 dark:text-rose-300 leading-relaxed">
                  {error}
                </p>
              </div>
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void loadDocument(request.url)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-gray-100 dark:bg-white/10 text-gray-700 dark:text-gray-200 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          )}

          {!loading && !error && asset?.isPdf && (
            <div className="w-full h-full flex flex-col gap-3">
              <iframe
                src={`${asset.objectUrl}#toolbar=1&navpanes=0&view=FitH`}
                title={request.title}
                className="w-full flex-1 min-h-[58vh] rounded-xl border border-[#D5E6DC] dark:border-[#1E4130] bg-white shadow-inner"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/90 dark:bg-[#0D2118]/90 border border-[#D5E6DC] dark:border-[#1E4130] text-[11px] text-[#517663] dark:text-[#88B8A0]">
                <span>
                  Viewing PDF document ({asset.fileName}). If your mobile browser limits inline PDFs, open in a full tab or download.
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={openInTab}
                    className="font-bold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                  >
                    Open Full Screen
                  </button>
                  <span>·</span>
                  <button
                    type="button"
                    onClick={() => triggerDocumentDownload(asset)}
                    className="font-bold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                  >
                    Download PDF
                  </button>
                </div>
              </div>
            </div>
          )}

          {!loading && !error && asset?.isImage && (
            <div className="w-full h-full flex items-center justify-center overflow-auto">
              <img
                src={asset.objectUrl}
                alt={request.title}
                style={{
                  transform: `scale(${zoom}) rotate(${rotation}deg)`,
                  transformOrigin: 'center center',
                }}
                className="max-w-full max-h-[68vh] object-contain rounded-xl shadow-lg transition-transform duration-150"
              />
            </div>
          )}

          {!loading && !error && asset && !asset.isPdf && !asset.isImage && (
            <div className="max-w-md w-full p-6 rounded-2xl bg-white dark:bg-[#0D2118] border border-gray-200 dark:border-white/10 text-center space-y-3 shadow-sm">
              <FileText className="w-9 h-9 text-emerald-600 mx-auto" />
              <div className="text-sm font-bold text-[#11261D] dark:text-[#E8F5EF]">
                {asset.fileName}
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Preview is not available for this file type ({asset.mimeType}).
              </p>
              <button
                type="button"
                onClick={() => triggerDocumentDownload(asset)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download File</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
