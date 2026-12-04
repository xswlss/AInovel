import { useState } from 'react';
import type { Book } from '../types/reader';

interface BookCoverProps {
  book: Book;
  className?: string;
}

const TONE_PALETTES: Record<Book['coverTone'], { bg: string; spine: string; text: string; rule: string }> = {
  slate: {
    bg: 'from-[#2A3540] to-[#1D252D]',
    spine: 'bg-[#141B21]',
    text: 'text-[#EAE7DF]',
    rule: 'border-[#EAE7DF]/25',
  },
  amber: {
    bg: 'from-[#5B412A] to-[#3B291B]',
    spine: 'bg-[#291B10]',
    text: 'text-[#F6EFE2]',
    rule: 'border-[#F6EFE2]/25',
  },
  jade: {
    bg: 'from-[#1F423B] to-[#152D28]',
    spine: 'bg-[#0E201C]',
    text: 'text-[#EBF3F0]',
    rule: 'border-[#EBF3F0]/25',
  },
  indigo: {
    bg: 'from-[#242D4B] to-[#171E34]',
    spine: 'bg-[#101526]',
    text: 'text-[#E6EAF5]',
    rule: 'border-[#E6EAF5]/25',
  },
  terracotta: {
    bg: 'from-[#5E3228] to-[#3D1E18]',
    spine: 'bg-[#2B140F]',
    text: 'text-[#F5EAE6]',
    rule: 'border-[#F5EAE6]/25',
  },
};

export function BookCover({ book, className = '' }: BookCoverProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const palette = TONE_PALETTES[book.coverTone] ?? TONE_PALETTES.slate;
  const showImage = Boolean(book.coverUrl) && !imgFailed;

  return (
    <div
      className={`relative overflow-hidden rounded-xl bg-stone-200 dark:bg-slate-800 aspect-[3/4] select-none ${className}`}
    >
      {showImage ? (
        <>
          <img
            src={book.coverUrl}
            alt={`${book.title} 封面`}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className={`h-full w-full object-cover transition-transform duration-300 ${
              book.coverUrl?.includes('xinghe')
                ? 'scale-[1.24] group-hover:scale-[1.27]'
                : 'group-hover:scale-[1.03]'
            }`}
          />
          {/* Subtle book spine crease & bottom legibility scrim */}
          <div className="pointer-events-none absolute inset-y-0 left-0 w-2.5 bg-gradient-to-r from-black/28 to-transparent" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />
          <div className="pointer-events-none absolute inset-x-3 bottom-3 text-white">
            <p className="font-editorial text-sm font-semibold leading-snug line-clamp-2 drop-shadow-sm">
              {book.title}
            </p>
            <p className="mt-0.5 text-[11px] text-white/80 truncate">{book.author}</p>
          </div>
        </>
      ) : (
        /* Cloth-bound archival typographic cover for locally imported TXT books */
        <div className={`relative flex h-full w-full flex-col justify-between bg-gradient-to-br ${palette.bg} p-4 ${palette.text}`}>
          <div className={`pointer-events-none absolute inset-y-0 left-0 w-2 ${palette.spine}`} />
          <div className={`ml-1.5 border-t pt-2.5 ${palette.rule}`}>
            <p className="text-[11px] tracking-wider opacity-75">{book.format} · {book.encoding}</p>
          </div>
          <div className="ml-1.5 my-auto">
            <h3 className="font-editorial text-lg font-semibold leading-snug line-clamp-3">
              {book.title}
            </h3>
            <p className="mt-2 text-xs opacity-75 truncate">{book.author}</p>
          </div>
          <div className={`ml-1.5 border-b pb-1 text-[10px] opacity-60 ${palette.rule}`}>
            共 {book.chapters.length} 章
          </div>
        </div>
      )}
    </div>
  );
}
