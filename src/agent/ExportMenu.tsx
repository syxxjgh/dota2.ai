import React, { useEffect, useRef, useState } from 'react';
import type { CoachReport } from '../coach/types';
import { trackEvent } from '../services/analytics';
import type { AgentHero, DeepReview } from './api';
import {
  exportReviewAsImage,
  exportReviewAsMarkdown,
  type Lang,
  type ReviewExportKind,
} from './reviewExport';

const TXT = {
  btnSubnav: { en: 'Export', zh: '导出', ru: 'Экспорт' },
  btnShare: { en: 'Export image', zh: '导出图片', ru: 'Экспорт PNG' },
  generating: { en: 'Generating…', zh: '生成中…', ru: 'Создание…' },
  exported: { en: 'Exported', zh: '已导出', ru: 'Готово' },
  menuLabel: { en: 'Export review options', zh: '复盘导出选项', ru: 'Варианты экспорта' },
  fullTitle: { en: 'Full review image (PNG)', zh: '导出完整长图 (PNG)', ru: 'Полный разбор (PNG)' },
  fullDesc: {
    en: 'Match banner, verdict, pros/cons and all walkthrough chapters.',
    zh: '包含战绩面板、核心结论、优缺点及全部逐层复盘章节。',
    ru: 'Шапка матча, итог, плюсы/минусы и все этапы разбора.',
  },
  summaryTitle: { en: 'Summary card (PNG)', zh: '导出核心摘要图 (PNG)', ru: 'Краткая карточка (PNG)' },
  summaryDesc: {
    en: 'Compact poster with stats, verdict, highlights and improvements.',
    zh: '轻量长图：包含关键数据、结论、亮点与核心改进建议。',
    ru: 'Компактная карточка со статистикой, итогом и советами.',
  },
  mdTitle: { en: 'Markdown notes (.md)', zh: '导出 Markdown 文本 (.md)', ru: 'Текст Markdown (.md)' },
  mdDesc: {
    en: 'Plain text review ready to paste into notes or chats.',
    zh: '完整纯文本复盘笔记，方便存档或二次整理。',
    ru: 'Полный текстовый конспект разбора для заметок.',
  },
  failed: {
    en: 'Could not export right now. Please try again.',
    zh: '导出失败，请稍后重试。',
    ru: 'Не удалось экспортировать. Повторите попытку.',
  },
} as const;

export interface ExportMenuProps {
  matchId: string;
  lang: Lang;
  hero: AgentHero;
  review: DeepReview;
  board?: CoachReport | null;
  model?: string | null;
  variant?: 'subnav' | 'share';
}

const ExportIcon: React.FC = () => (
  <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M8 2.5v7.5" />
    <path d="M5 7l3 3 3-3" />
    <path d="M2.5 11.5v1.5a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-1.5" />
  </svg>
);

export const ExportMenu: React.FC<ExportMenuProps> = ({
  matchId,
  lang,
  hero,
  review,
  board = null,
  model = null,
  variant = 'subnav',
}) => {
  const t = (b: Record<Lang, string>) => b[lang] ?? b.en;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<ReviewExportKind | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onPointer = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointer);
    };
  }, [open]);

  const runExport = async (kind: ReviewExportKind) => {
    if (busy) return;
    setError(null);
    setBusy(kind);
    const input = { matchId, lang, hero, review, board, model };
    try {
      if (kind === 'markdown') {
        exportReviewAsMarkdown(input);
      } else {
        await exportReviewAsImage(input, kind);
      }
      trackEvent('report_shared', { target: 'export', method: kind, matchId });
      setDone(true);
      setOpen(false);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setDone(false), 2200);
    } catch {
      setError(t(TXT.failed));
    } finally {
      setBusy(null);
    }
  };

  const buttonText = busy
    ? t(TXT.generating)
    : done
      ? t(TXT.exported)
      : t(variant === 'subnav' ? TXT.btnSubnav : TXT.btnShare);

  const btnClass = variant === 'subnav' ? 'ag-subnav-export' : 'ag-btn';

  return (
    <div ref={wrapRef} className={`ag-export-wrap is-${variant}`}>
      <button
        type="button"
        className={btnClass}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={Boolean(busy)}
        onClick={() => {
          setError(null);
          setOpen((v) => !v);
        }}
      >
        <ExportIcon />
        <span>{buttonText}</span>
      </button>
      {open && (
        <div
          className={`ag-export-pop${variant === 'share' ? ' is-left' : ''}`}
          role="menu"
          aria-label={t(TXT.menuLabel)}
        >
          <button
            type="button"
            role="menuitem"
            className="ag-export-item"
            disabled={Boolean(busy)}
            onClick={() => { void runExport('full'); }}
          >
            <span className="ag-export-item-title">{t(TXT.fullTitle)}</span>
            <span className="ag-export-item-desc">{t(TXT.fullDesc)}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="ag-export-item"
            disabled={Boolean(busy)}
            onClick={() => { void runExport('summary'); }}
          >
            <span className="ag-export-item-title">{t(TXT.summaryTitle)}</span>
            <span className="ag-export-item-desc">{t(TXT.summaryDesc)}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="ag-export-item"
            disabled={Boolean(busy)}
            onClick={() => { void runExport('markdown'); }}
          >
            <span className="ag-export-item-title">{t(TXT.mdTitle)}</span>
            <span className="ag-export-item-desc">{t(TXT.mdDesc)}</span>
          </button>
          {busy && <p className="ag-export-status" role="status">{t(TXT.generating)}</p>}
          {error && <p className="ag-export-err" role="alert">{error}</p>}
        </div>
      )}
    </div>
  );
};
