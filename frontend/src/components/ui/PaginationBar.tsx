'use client';

import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export interface PaginationBarProps {
  page: number;
  totalPages: number;
  totalItems?: number;
  pageSize?: number;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange?: (nextSize: number) => void;
  pageSizeOptions?: number[];
  loading?: boolean;
  itemLabel?: string;
  className?: string;
}

function buildPageNumbers(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, idx) => idx + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(total - 1, current + 1);

  if (left > 2) pages.push('ellipsis');
  for (let i = left; i <= right; i++) pages.push(i);
  if (right < total - 1) pages.push('ellipsis');
  pages.push(total);
  return pages;
}

/**
 * Shared accessible pagination bar displaying item ranges, optional page size,
 * and condensed page links across all dashboard and marketplace lists.
 */
export function PaginationBar({
  page,
  totalPages,
  totalItems,
  pageSize = 20,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 20, 50],
  loading = false,
  itemLabel = 'results',
  className = '',
}: PaginationBarProps) {
  const safeTotalPages = Math.max(1, totalPages);
  const safePage = Math.min(Math.max(1, page), safeTotalPages);

  if (totalItems !== undefined && totalItems === 0 && safeTotalPages <= 1) {
    return null;
  }
  if (totalItems === undefined && safeTotalPages <= 1) {
    return null;
  }

  const startIdx = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endIdx = totalItems !== undefined ? Math.min(safePage * pageSize, totalItems) : safePage * pageSize;
  const pages = buildPageNumbers(safePage, safeTotalPages);

  return (
    <div
      className={`px-4 py-3 border-t border-gray-100 dark:border-[#163D2F] bg-[#FAFBF9] dark:bg-[#071912]/60 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs ${className}`}
    >
      <div className="flex items-center gap-3 text-gray-600 dark:text-gray-400">
        <span>
          {totalItems !== undefined ? (
            <>
              Showing <strong className="text-[#142E24] dark:text-[#E6F0EB]">{startIdx}</strong>–
              <strong className="text-[#142E24] dark:text-[#E6F0EB]">{endIdx}</strong> of{' '}
              <strong className="text-[#142E24] dark:text-[#E6F0EB]">{totalItems}</strong> {itemLabel}
            </>
          ) : (
            <>
              Page <strong className="text-[#142E24] dark:text-[#E6F0EB]">{safePage}</strong> of{' '}
              <strong className="text-[#142E24] dark:text-[#E6F0EB]">{safeTotalPages}</strong>
            </>
          )}
        </span>

        {onPageSizeChange && (
          <label className="inline-flex items-center gap-1.5 text-[11px] font-medium">
            <span className="text-gray-400">Rows:</span>
            <select
              value={pageSize}
              disabled={loading}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              aria-label="Rows per page"
              className="px-2 py-1 rounded-lg border border-[#E3EAE5] dark:border-[#163D2F] bg-white dark:bg-[#0A2218] text-[#142E24] dark:text-[#E6F0EB] font-semibold focus:outline-none focus:border-emerald-500 cursor-pointer"
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {safeTotalPages > 1 && (
        <nav aria-label="Pagination" className="flex items-center gap-1">
          <button
            type="button"
            disabled={safePage <= 1 || loading}
            onClick={() => onPageChange(safePage - 1)}
            aria-label="Previous page"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E3EAE5] dark:border-[#163D2F] bg-white dark:bg-[#0A2218] text-gray-700 dark:text-gray-200 font-semibold hover:bg-gray-50 dark:hover:bg-[#0E2E20] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Prev</span>
          </button>

          {pages.map((entry, idx) =>
            entry === 'ellipsis' ? (
              <span key={`e-${idx}`} className="px-1.5 text-gray-400 select-none">
                ...
              </span>
            ) : (
              <button
                key={entry}
                type="button"
                disabled={loading}
                onClick={() => onPageChange(entry)}
                aria-current={entry === safePage ? 'page' : undefined}
                className={`min-w-[30px] h-7 px-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  entry === safePage
                    ? 'bg-[#059669] text-white shadow-2xs'
                    : 'border border-[#E3EAE5] dark:border-[#163D2F] bg-white dark:bg-[#0A2218] text-gray-700 dark:text-gray-300 hover:bg-emerald-50 dark:hover:bg-[#0E2E20]'
                }`}
              >
                {entry}
              </button>
            )
          )}

          <button
            type="button"
            disabled={safePage >= safeTotalPages || loading}
            onClick={() => onPageChange(safePage + 1)}
            aria-label="Next page"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E3EAE5] dark:border-[#163D2F] bg-white dark:bg-[#0A2218] text-gray-700 dark:text-gray-200 font-semibold hover:bg-gray-50 dark:hover:bg-[#0E2E20] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            <span className="hidden sm:inline">Next</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </nav>
      )}
    </div>
  );
}
