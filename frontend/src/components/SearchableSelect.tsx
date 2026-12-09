import { useEffect, useMemo, useRef, useState } from 'react';

export interface SelectOption {
  value: string;
  label: string;
}

interface SearchableSelectProps {
  options: SelectOption[];
  value: string;
  placeholder: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  hasError?: boolean;
  onChange: (value: string) => void;
  onBlur?: () => void;
}

function normalizeVN(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

export default function SearchableSelect({
  options,
  value,
  placeholder,
  searchPlaceholder = 'Gõ để tìm nhanh...',
  disabled = false,
  hasError = false,
  onChange,
  onBlur,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) || null,
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = normalizeVN(query);
    if (!q) return options;
    return options.filter((opt) => normalizeVN(opt.label).includes(q));
  }, [options, query]);

  useEffect(() => {
    if (open) {
      window.setTimeout(() => inputRef.current?.focus(), 0);
    } else {
      setQuery('');
    }
  }, [open]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        if (open) {
          setOpen(false);
          onBlur?.();
        }
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open, onBlur]);

  const toggleOpen = () => {
    if (disabled) return;
    if (open) {
      setOpen(false);
      onBlur?.();
    } else {
      setOpen(true);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={toggleOpen}
        className={`w-full px-4 py-2.5 rounded-xl text-sm text-left flex items-center justify-between gap-2 transition-all focus:outline-none disabled:opacity-60 disabled:cursor-not-allowed ${
          hasError
            ? 'bg-error-container/25 border-2 border-error ring-2 ring-error/15 text-on-surface'
            : open
              ? 'bg-surface border border-primary ring-2 ring-primary/15 text-on-surface'
              : 'bg-surface border border-outline-variant hover:border-primary/70 text-on-surface'
        }`}
      >
        <span className={`truncate ${selectedOption ? 'text-on-surface font-medium' : 'text-outline'}`}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <span className="material-symbols-outlined text-[20px] text-outline shrink-0">
          {open ? 'expand_less' : 'expand_more'}
        </span>
      </button>

      {open && !disabled && (
        <div className="absolute z-40 mt-1.5 w-full rounded-2xl bg-[#fffdf9] border border-outline-variant shadow-xl overflow-hidden">
          <div className="p-2 border-b border-outline-variant/60 bg-surface-container-low/60">
            <div className="relative">
              <span className="material-symbols-outlined text-[18px] text-outline absolute left-2.5 top-1/2 -translate-y-1/2">
                search
              </span>
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-[#fffdf9] border border-outline-variant text-sm focus:outline-none focus:border-primary"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-outline hover:text-primary"
                >
                  <span className="material-symbols-outlined text-[16px]">close</span>
                </button>
              )}
            </div>
          </div>

          <ul className="max-h-56 overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <li className="px-4 py-3 text-xs text-outline text-center">
                Không tìm thấy kết quả phù hợp
              </li>
            ) : (
              filtered.map((opt) => {
                const active = opt.value === value;
                return (
                  <li key={opt.value}>
                    <button
                      type="button"
                      onClick={() => {
                        onChange(opt.value);
                        setOpen(false);
                      }}
                      className={`w-full px-4 py-2 text-left text-sm flex items-center justify-between transition-colors ${
                        active
                          ? 'bg-primary-fixed/60 text-on-primary-fixed font-bold'
                          : 'text-on-surface hover:bg-surface-container-low'
                      }`}
                    >
                      <span className="truncate">{opt.label}</span>
                      {active && (
                        <span className="material-symbols-outlined text-[16px] text-primary shrink-0">
                          check
                        </span>
                      )}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
