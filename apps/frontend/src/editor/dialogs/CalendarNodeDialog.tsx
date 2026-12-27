// CalendarNodeDialog — 떠 있는 도구막대 ▸ [첨부 추가] 맨 아래 "캘린더 추가…" (2026-12-13 사용자 요청으로
// [+] 메뉴에서 옮김). 단위를 고른다:
//   · 주 (월~일)   — 날짜 하나를 받아 그 주의 노드(`[NN주] 시작 ~ 끝`)와 날짜 노드 7개. **노드로만** 넣는다.
//   · 월 (YYYY/MM) — 그 달의 주 노드·날짜 노드, 또는 노드 내용에 달력 표 한 장.
//   · 분기 · 반기 · 1년 — `YYYY/MM` 월 노드(원하면 각 달 아래 주·날짜 노드까지), 또는 **한 달에 노드 하나씩** 그 달의
//     달력 표를 글로 가진 월 노드(분기 3 · 반기 6 · 1년 12개 — 한 노드에 여러 달을 몰아넣지 않는다, 2026-12-13).
// 노드 글(과 조상)에서 읽은 년도·월을 **미리 채워** 보여 준다 (parseYearMonth). 글에 정보가 없으면 오늘이 기본.
// 넣기는 `addChildOutlineBulk` / `updateNodeText` 한 번 — undo 한 단계.

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ThemeTokens } from '@/components/design-tokens/theme';
import { DialogXButton } from '@/components/ui/DialogFrame';
import { findNodeInMap, useDocumentStore } from '@/stores/documentStore';
import {
  appendBlock, calendarPreview, calendarTable, monthTableOutline, monthsOutline, monthsPreview, singleWeekOutline,
  unitMonths, weekOutline, weekPreview, type CalendarUnit, type WeekStart, type YearMonth,
} from '@/utils/calendarNodes';
import { holidayTableCovers } from '@/utils/koreanHolidays';
import { useTr } from '@/i18n';
import { rich } from '@/i18n/rich';

// 폰 대화상자 규칙(data-mm-*) — 불러오기만 하면 CSS 가 한 번 들어간다
import '@/components/ui/mobileCss';
interface Props {
  t: ThemeTokens;
  parentId: string;
  parentLabel: string;
  initial: YearMonth;
  onClose: () => void;
}

const UNITS: CalendarUnit[] = ['week', 'month', 'quarter', 'half', 'year'];
const pad2 = (n: number) => String(n).padStart(2, '0');
const isoDate = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const parseIso = (s: string): Date | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]) ? d : null;
};

export function CalendarNodeDialog({ t, parentId, parentLabel, initial, onClose }: Props) {
  const tr = useTr();
  const addChildOutlineBulk = useDocumentStore((s) => s.addChildOutlineBulk);
  const updateNodeText = useDocumentStore((s) => s.updateNodeText);
  const today = useMemo(() => new Date(), []);
  // 글에서 년월이 읽히면 "월"부터, 년도만이면 "1년", 아무것도 없으면 "주" 가 기본
  const [unit, setUnit] = useState<CalendarUnit>(initial.month ? 'month' : initial.year ? 'year' : 'week');
  const [year, setYear] = useState<string>(String(initial.year ?? today.getFullYear()));
  const [month, setMonth] = useState<string>(String(initial.month ?? today.getMonth() + 1));
  const [quarter, setQuarter] = useState<string>(String(Math.floor(((initial.month ?? today.getMonth() + 1) - 1) / 3) + 1));
  const [half, setHalf] = useState<string>((initial.month ?? today.getMonth() + 1) <= 6 ? '1' : '2');
  const [date, setDate] = useState<string>(isoDate(initial.year && initial.month ? new Date(initial.year, initial.month - 1, 1) : today));
  const [asTable, setAsTable] = useState(false);
  const [withWeeks, setWithWeeks] = useState(false);
  const [weekStart, setWeekStart] = useState<WeekStart>(1);
  const firstRef = useRef<HTMLSelectElement | null>(null);
  useEffect(() => { firstRef.current?.focus(); }, []);

  const y = Number(year);
  const yearOk = /^\d{4}$/.test(year) && y >= 1900 && y <= 2199;
  const m = Number(month);
  const weekDate = parseIso(date);
  const tableMode = unit !== 'week' && asTable;
  const months = unit === 'quarter' ? unitMonths('quarter', Number(quarter)) : unit === 'half' ? unitMonths('half', Number(half)) : unitMonths('year');
  const valid = unit === 'week' ? !!weekDate : yearOk;

  const preview = useMemo(() => {
    if (unit === 'week') return weekDate ? weekPreview(weekDate, weekStart) : tr('editor.calendar.dateInvalid');
    if (!yearOk) return tr('editor.calendar.yearInvalid');
    if (unit === 'month') return calendarPreview(y, m, tableMode, weekStart);
    return monthsPreview(y, months, tableMode, withWeeks);
  }, [unit, weekDate, weekStart, yearOk, y, m, tableMode, months, withWeeks, tr]);
  const showsDays = unit === 'week' || (unit === 'month' && !tableMode) || (unit !== 'month' && !tableMode && withWeeks);
  const holidayYear = unit === 'week' ? weekDate?.getFullYear() : yearOk ? y : undefined;
  const holidayNote = showsDays && holidayYear
    ? (holidayTableCovers(holidayYear) ? tr('editor.calendar.holidayNote') : tr('editor.calendar.holidayPartial', { y: holidayYear }))
    : null;

  const submit = () => {
    if (!valid) return;
    if (unit === 'week') {
      if (weekDate) addChildOutlineBulk(parentId, singleWeekOutline(weekDate, weekStart));
    } else if (tableMode && unit === 'month') {
      // 한 달 — 선택 노드의 내용 끝에 그 달의 표
      const node = findNodeInMap(useDocumentStore.getState().map, parentId);
      updateNodeText(parentId, appendBlock(node?.text ?? '', calendarTable(y, m, weekStart)));
    } else if (tableMode) {
      // 분기·반기·1년 — 달마다 노드 하나, 그 노드 글에 그 달의 표
      addChildOutlineBulk(parentId, monthTableOutline(y, months, weekStart));
    } else if (unit === 'month') {
      addChildOutlineBulk(parentId, weekOutline(y, m, weekStart));
    } else {
      addChildOutlineBulk(parentId, monthsOutline(y, months, withWeeks, weekStart));
    }
    onClose();
  };

  const field: React.CSSProperties = {
    height: 30, padding: '0 8px', borderRadius: 6, border: `1px solid ${t.border}`,
    background: t.surfaceAlt, color: t.text, fontSize: 13, outline: 'none',
  };
  const lbl: React.CSSProperties = { fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap' };
  const row: React.CSSProperties = { display: 'flex', gap: 10, alignItems: 'center', marginBottom: 10, flexWrap: 'wrap' };
  const radio = (checked: boolean, disabled: boolean, label: string, onPick: () => void, testId: string, title?: string) => (
    <label title={title} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, color: disabled ? t.textSubtle : t.text, cursor: disabled ? 'default' : 'pointer' }}>
      <input type="radio" name="calendar-mode" data-testid={testId} checked={checked} disabled={disabled} onChange={onPick} />
      {label}
    </label>
  );
  const yearInput = (
    <>
      <label style={lbl}>{tr('editor.calendar.year')}</label>
      <input
        data-testid="calendar-year"
        value={year}
        inputMode="numeric"
        onChange={(e) => setYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
        style={{ ...field, width: 72, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}
      />
    </>
  );

  return createPortal(
    <div
      onClick={onClose}
      onKeyDown={(e) => {
        if (e.key === 'Escape') { e.preventDefault(); onClose(); }
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); }
      }}
      data-mm-dialog-overlay=""
      style={{
        position: 'fixed', inset: 0, zIndex: 1200,
        background: 'rgba(0,0,0,0.35)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        data-testid="calendar-dialog"
        data-mm-dialog=""
        data-mm-touch=""
        style={{
          position: 'relative', width: 440, maxWidth: '92vw',
          background: t.surface, color: t.text,
          borderRadius: 12, border: `1px solid ${t.border}`,
          boxShadow: '0 12px 40px rgba(0,0,0,0.3)',
          padding: 18, fontFamily: 'inherit',
          maxHeight: 'calc(100dvh - 32px)', overflowY: 'auto', boxSizing: 'border-box',
        }}
      >
        <DialogXButton t={t} testId="calendar-dialog-x" onClose={onClose} />
        <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 4, paddingRight: 34 }}>{tr('editor.calendar.title')}</div>
        <div style={{ fontSize: 11.5, color: t.textMuted, marginBottom: 12, lineHeight: 1.5 }}>
          {rich(tr('editor.calendar.desc'), { parent: <b style={{ color: t.text }}>{parentLabel}</b> }, { color: t.text })}
        </div>

        <div style={row}>
          <label style={lbl}>{tr('editor.calendar.unit')}</label>
          <select ref={firstRef} data-testid="calendar-unit" value={unit} onChange={(e) => setUnit(e.target.value as CalendarUnit)} style={{ ...field, width: 170, cursor: 'pointer' }}>
            {UNITS.map((u) => <option key={u} value={u}>{tr(`editor.calendar.unit.${u}`)}</option>)}
          </select>
        </div>

        {unit === 'week' && (
          <div style={row}>
            <label style={lbl}>{tr('editor.calendar.date')}</label>
            <input data-testid="calendar-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} style={{ ...field, width: 160 }} />
          </div>
        )}
        {unit === 'month' && (
          <div style={row}>
            {yearInput}
            <label style={{ ...lbl, marginLeft: 4 }}>{tr('editor.calendar.month')}</label>
            <select data-testid="calendar-month" value={month} onChange={(e) => setMonth(e.target.value)} style={{ ...field, width: 110, cursor: 'pointer' }}>
              {Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={String(i + 1)}>{pad2(i + 1)}</option>)}
            </select>
            <span style={{ fontSize: 11.5, color: t.textMuted }}>{yearOk ? `${y}/${pad2(m)}` : ''}</span>
          </div>
        )}
        {unit === 'quarter' && (
          <div style={row}>
            {yearInput}
            <label style={{ ...lbl, marginLeft: 4 }}>{tr('editor.calendar.quarter')}</label>
            <select data-testid="calendar-quarter" value={quarter} onChange={(e) => setQuarter(e.target.value)} style={{ ...field, width: 150, cursor: 'pointer' }}>
              {[1, 2, 3, 4].map((q) => <option key={q} value={String(q)}>{tr('editor.calendar.quarterOption', { n: q })}</option>)}
            </select>
          </div>
        )}
        {unit === 'half' && (
          <div style={row}>
            {yearInput}
            <label style={{ ...lbl, marginLeft: 4 }}>{tr('editor.calendar.half')}</label>
            <select data-testid="calendar-half" value={half} onChange={(e) => setHalf(e.target.value)} style={{ ...field, width: 150, cursor: 'pointer' }}>
              <option value="1">{tr('editor.calendar.halfFirst')}</option>
              <option value="2">{tr('editor.calendar.halfSecond')}</option>
            </select>
          </div>
        )}
        {unit === 'year' && <div style={row}>{yearInput}</div>}

        <div style={{ ...row, gap: 14 }}>
          <span style={lbl}>{tr('editor.calendar.mode')}</span>
          {radio(!tableMode, false, tr('editor.calendar.modeNodes'), () => setAsTable(false), 'calendar-mode-nodes')}
          {radio(tableMode, unit === 'week', tr('editor.calendar.modeTable'), () => setAsTable(true), 'calendar-mode-table',
            unit === 'week' ? tr('editor.calendar.modeTableWeekNA') : tr('editor.calendar.asTableTitle'))}
        </div>
        {unit !== 'week' && unit !== 'month' && !tableMode && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, marginBottom: 10, cursor: 'pointer' }}>
            <input type="checkbox" data-testid="calendar-with-weeks" checked={withWeeks} onChange={(e) => setWithWeeks(e.target.checked)} />
            {tr('editor.calendar.withWeeks')}
          </label>
        )}
        {(showsDays || tableMode) && (
          <div style={row}>
            <label style={lbl}>{tr('editor.calendar.weekStart')}</label>
            <select data-testid="calendar-week-start" value={String(weekStart)} onChange={(e) => setWeekStart(e.target.value === '0' ? 0 : 1)} style={{ ...field, width: 'auto', flex: 1, minWidth: 150, maxWidth: 330, cursor: 'pointer' }}>
              <option value="1">{tr('editor.calendar.weekStartMon')}</option>
              <option value="0">{tr('editor.calendar.weekStartSun')}</option>
            </select>
          </div>
        )}
        {holidayNote && (
          <div style={{ fontSize: 11, color: t.textMuted, marginBottom: 8 }}>{holidayNote}</div>
        )}
        <div
          data-testid="calendar-preview"
          style={{
            fontSize: 12, padding: '8px 10px', borderRadius: 7, marginBottom: 14,
            background: t.surfaceAlt, border: `1px dashed ${t.border}`, color: valid ? t.text : t.danger,
          }}
        >
          {preview}
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button
            onClick={onClose}
            style={{ height: 32, padding: '0 14px', borderRadius: 7, border: `1px solid ${t.border}`, background: t.surface, color: t.text, cursor: 'pointer', fontSize: 12.5 }}
          >{tr('editor.dlg.cancelEsc')}</button>
          <button
            data-testid="calendar-dialog-save"
            onClick={submit}
            disabled={!valid}
            style={{
              height: 32, padding: '0 16px', borderRadius: 7, border: 'none',
              background: valid ? t.primary : t.border, color: '#fff', cursor: valid ? 'pointer' : 'default',
              fontSize: 12.5, fontWeight: 700,
            }}
          >{tr('editor.dlg.okCtrlEnter')}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
