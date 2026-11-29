// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  buildExportFileName,
  buildReviewMarkdown,
  orderReviewChapters,
  renderReviewToBlob,
  wrapText,
  type ReviewExportInput,
} from './reviewExport';
import { ExportMenu } from './ExportMenu';
import type { CoachReport } from '../coach/types';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const sampleInput: ReviewExportInput = {
  matchId: '9109230887',
  lang: 'zh',
  model: 'deepseek-chat',
  hero: {
    hero: 'troll_warlord',
    team: 'radiant',
    hero_id: 95,
    en: 'Troll Warlord',
    zh: '巨魔战将',
    ru: 'Troll Warlord',
  },
  board: {
    schema: 'dota2.ai/coach-report@1',
    match: {
      id: 9109230887,
      duration: 2430,
      radiant_win: false,
      score: [28, 41],
      patch: '7.42',
      mode: { en: 'All Pick', zh: '全阵营选择' },
      ranked: true,
      start_time: 1795800000,
      parsed: true,
      replay_available: true,
      turbo: false,
    },
    players: [
      {
        slot: 0,
        radiant: true,
        hero: { id: 95, en: 'Troll Warlord', zh: '巨魔战将', slug: 'troll_warlord', img: null, icon: null, roles: ['Carry'] },
        name: 'Player',
        rank_tier: 52,
        kda: [8, 7, 11],
        last_hits: 312,
        denies: 14,
        gpm: 625,
        xpm: 680,
        net_worth: 24500,
        hero_damage: 34200,
        tower_damage: 4500,
        level: 25,
        items: [],
        benchmarks: null,
      },
    ],
    timeline: null,
    data_gaps: [],
  } as CoachReport,
  review: {
    schema: 'dota2.ai/deep-review@1',
    match_id: 9109230887,
    hero: 'troll_warlord',
    lang: 'zh',
    verdict: '中期 BKB 未开先被抓导致两波关键肉山团溃败。',
    highlights: [
      {
        title: '对线期压制成功',
        detail: '前 10 分钟正反补领先对面三号位。',
        evidence: [{ refs: ['lane:troll_warlord'], clock: '10:00', fact: '10 分钟 68 正补 12 反补。' }],
      },
    ],
    findings: [
      {
        title: '缺少 BKB 前强行接肉山团',
        claim: '24 分钟尚未拿到黑皇杖时在河道接团被先手秒杀。',
        evidence: [{ refs: ['fight:5'], clock: '24:15', fact: '吃满控制 4.2 秒直接阵亡。' }],
        fix: '差 600 金时避战刷完 BKB 再集结控盾。',
      },
    ],
    chapters: [
      {
        topic: 'midgame',
        title: '20–30 分钟肉山节奏',
        analysis: '多次无视野带线导致被抓。',
        evidence: [{ refs: ['death:3'], clock: '26:10', fact: '上路二塔前无眼被三人包夹。' }],
      },
      {
        topic: 'draft',
        title: '阵容克制分析',
        analysis: '对面多点控，BKB 是本局核心刚需。',
        evidence: [],
      },
    ],
    blind_spots: ['队内语音沟通内容录像无法体现。'],
    game_plan: {
      against_your_plan: '前期发育节奏符合核心预期，但中期抓人脱节。',
      main_reason: 'your_play',
      why: '核心几波走位与开 BKB 时机可直接决定团战走向。',
      evidence: [],
    },
    data_patch: { name: '7.42', exact: true, known_from: 'match_data' },
  },
};

describe('reviewExport', () => {
  it('sanitizes filenames for full PNG, summary PNG, and markdown', () => {
    expect(buildExportFileName('9109230887', 'troll_warlord', 'full')).toBe('dota2-review-9109230887-troll_warlord-full.png');
    expect(buildExportFileName('9109230887', 'troll_warlord', 'summary')).toBe('dota2-review-9109230887-troll_warlord-summary.png');
    expect(buildExportFileName('9109230887', 'Troll Warlord!', 'markdown')).toBe('dota2-review-9109230887-troll-warlord.md');
  });

  it('orders walkthrough chapters chronologically', () => {
    const ordered = orderReviewChapters(sampleInput.review.chapters);
    expect(ordered.map((c) => c.topic)).toEqual(['draft', 'midgame']);
  });

  it('wraps CJK and English text across lines while respecting width and newlines', () => {
    const measure = (s: string) => s.length * 10;
    const cjkLines = wrapText(measure, '中期没有BKB强行接团，导致连续掉盾。', 80);
    expect(cjkLines.length).toBeGreaterThan(1);
    for (const line of cjkLines) {
      expect(line.startsWith('，')).toBe(false);
      expect(line.startsWith('。')).toBe(false);
    }

    const multiPara = wrapText(measure, 'First line words here\nSecond superlongwordwithoutspaces', 100);
    expect(multiPara[0]).toBe('First line');
    expect(multiPara.length).toBeGreaterThanOrEqual(3);
  });

  it('builds complete Markdown document with stats, highlights, fixes, ordered chapters, and attribution', () => {
    const md = buildReviewMarkdown(sampleInput);
    expect(md).toContain('# Dota 2 复盘报告 — 巨魔战将 (#9109230887)');
    expect(md).toContain('8/7/11');
    expect(md).toContain('中期 BKB 未开先被抓导致两波关键肉山团溃败。');
    expect(md).toContain('差 600 金时避战刷完 BKB 再集结控盾。');
    expect(md.indexOf('阵容克制分析')).toBeLessThan(md.indexOf('20–30 分钟肉山节奏'));
    expect(md).toContain('队内语音沟通内容录像无法体现。');
  });

  it('renders full and summary posters onto a 2D canvas and produces a PNG Blob', async () => {
    const drawCalls: string[] = [];
    const fakeCtx: Record<string, unknown> = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      font: '',
      textBaseline: 'top',
      textAlign: 'left',
      measureText: (s: string) => ({ width: String(s).length * 8 }),
      fillRect: () => { drawCalls.push('fillRect'); },
      strokeRect: () => {},
      beginPath: () => {},
      closePath: () => {},
      moveTo: () => {},
      arcTo: () => {},
      arc: () => {},
      fill: () => {},
      stroke: () => {},
      save: () => {},
      restore: () => {},
      clip: () => {},
      scale: () => {},
      drawImage: () => {},
      fillText: (txt: string) => { drawCalls.push(`text:${txt}`); },
      createLinearGradient: () => ({ addColorStop: () => {} }),
      createRadialGradient: () => ({ addColorStop: () => {} }),
    };

    const origCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      const el = origCreate(tagName);
      if (tagName.toLowerCase() === 'canvas') {
        const c = el as HTMLCanvasElement;
        vi.spyOn(c, 'getContext').mockReturnValue(fakeCtx as unknown as CanvasRenderingContext2D);
        vi.spyOn(c, 'toBlob').mockImplementation((cb) => {
          cb(new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }));
        });
      }
      return el;
    });

    const fullBlob = await renderReviewToBlob(sampleInput, 'full');
    expect(fullBlob.type).toBe('image/png');
    expect(fullBlob.size).toBeGreaterThan(0);
    expect(drawCalls.some((c) => c.includes('20–30 分钟肉山节奏'))).toBe(true);

    drawCalls.length = 0;
    const summaryBlob = await renderReviewToBlob(sampleInput, 'summary');
    expect(summaryBlob.type).toBe('image/png');
    expect(drawCalls.some((c) => c.includes('20–30 分钟肉山节奏'))).toBe(false);
    expect(drawCalls.some((c) => c.includes('缺少 BKB 前强行接肉山团'))).toBe(true);
  });

  it('opens ExportMenu and exports markdown cleanly', async () => {
    const createObjectUrl = vi.fn(() => 'blob:mock-review');
    const revokeObjectUrl = vi.fn();
    vi.stubGlobal('URL', { ...URL, createObjectURL: createObjectUrl, revokeObjectURL: revokeObjectUrl });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    render(
      React.createElement(ExportMenu, {
        matchId: sampleInput.matchId,
        lang: 'zh',
        hero: sampleInput.hero,
        review: sampleInput.review,
        board: sampleInput.board,
        model: sampleInput.model,
        variant: 'subnav',
      }),
    );

    const trigger = screen.getByRole('button', { name: '导出' });
    fireEvent.click(trigger);

    const mdItem = screen.getByRole('menuitem', { name: /导出 Markdown 文本/ });
    fireEvent.click(mdItem);

    await waitFor(() => {
      expect(createObjectUrl).toHaveBeenCalledTimes(1);
      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('button', { name: '已导出' })).toBeTruthy();
    });
  });
});
