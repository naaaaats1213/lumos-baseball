// 小さな Excel（.xlsx）書き出し：ライブラリなしで、無圧縮の ZIP に SpreadsheetML を詰める
// 使い方：XlsxLite.build([{ name, rows: [[セル, ...], ...], widths?: [...], merges?: ['B2:E2'] }]) → Blob
// セル：数値・文字・null、または { v, t: 'avg'|'pct'|'date'|'yen'|'int'|'dec2'|'head'|'title'|'bold'|'sub' }
(function () {
  'use strict';
  const crcTable = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (u8) => { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = crcTable[(c ^ u8[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const enc = new TextEncoder();
  // 無圧縮 ZIP
  const zip = (files) => {
    const parts = [], central = [];
    let off = 0;
    const d = new Date();
    const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    for (const f of files) {
      const name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = crc32(data);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint16(10, dosTime, true); h.setUint16(12, dosDate, true);
      h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
      parts.push(new Uint8Array(h.buffer), name, data);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true); c.setUint16(12, dosTime, true); c.setUint16(14, dosDate, true);
      c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
      central.push(new Uint8Array(c.buffer), name);
      off += 30 + name.length + data.length;
    }
    const csize = central.reduce((t, x) => t + x.length, 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
    return new Blob([...parts, ...central, new Uint8Array(e.buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  };
  const x = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  const colName = (n) => { let s = ''; n++; while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  // スタイル番号
  const ST = { def: 0, head: 1, avg: 2, pct: 3, date: 4, title: 5, yen: 6, int: 7, dec2: 8, bold: 9, sub: 10, text: 11, note: 12 };
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="4"><numFmt numFmtId="164" formatCode=".000"/><numFmt numFmtId="165" formatCode="0.0%"/><numFmt numFmtId="166" formatCode="yyyy/m/d"/><numFmt numFmtId="167" formatCode="&quot;¥&quot;#,##0"/></numFmts>
<fonts count="4"><font><sz val="10"/><name val="Meiryo UI"/><family val="2"/></font><font><b/><sz val="10"/><name val="Meiryo UI"/><family val="2"/></font><font><b/><sz val="13"/><name val="Meiryo UI"/><family val="2"/></font><font><b/><sz val="11"/><name val="Meiryo UI"/><family val="2"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8EFE9"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFB4B4B4"/></left><right style="thin"><color rgb="FFB4B4B4"/></right><top style="thin"><color rgb="FFB4B4B4"/></top><bottom style="thin"><color rgb="FFB4B4B4"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="13">
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
<xf numFmtId="166" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="167" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
<xf numFmtId="1" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
<xf numFmtId="2" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"/>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="49" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="標準" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
  // 日付（"2026-04-28"）→ Excel の通し番号
  const serial = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s)); if (!m) return null; return (Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86400000; };
  const textW = (s) => [...String(s)].reduce((w, ch) => w + (/[ -~｡-ﾟ]/.test(ch) ? 1.1 : 2.1), 0);
  const cellXml = (ref, c) => {
    if (c == null) return '';
    if (c === '') return `<c r="${ref}" s="${ST.def}"/>`;
    let v = c, t = '';
    if (typeof c === 'object' && !(c instanceof Date)) { v = c.v; t = c.t || ''; }
    if (v == null || v === '' || (typeof v === 'number' && !isFinite(v))) {
      return t === 'head' || t === 'title' || t === 'bold' || t === 'sub' || t === 'note' ? `<c r="${ref}" s="${ST[t]}"/>` : (t ? `<c r="${ref}" s="${ST.def}"/>` : '');
    }
    if (t === 'date') { const n = serial(v); return n == null ? `<c r="${ref}" s="${ST.def}" t="inlineStr"><is><t>${x(v)}</t></is></c>` : `<c r="${ref}" s="${ST.date}"><v>${n}</v></c>`; }
    if (typeof v === 'number') return `<c r="${ref}" s="${ST[t] != null && !['head', 'title', 'sub', 'text', 'note'].includes(t) ? ST[t] : ST.def}"><v>${v}</v></c>`;
    return `<c r="${ref}" s="${ST[t] != null ? ST[t] : ST.def}" t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`;
  };
  // 1枚のシート：A列（幅3.0）と1行目（高さ20）は空ける。データは B2 から
  const sheetXml = (sh) => {
    const rows = sh.rows || [];
    const ncol = Math.max(1, ...rows.map((r) => r.length));
    const widths = Array.from({ length: ncol }, (_, k) => {
      if (sh.widths && sh.widths[k]) return sh.widths[k];
      let w = 4;
      for (const r of rows) { const c = r[k]; if (c == null) continue; const o = typeof c === 'object' ? c : { v: c }; if (o.t === 'title' || o.t === 'sub' || o.t === 'note' || o.span) continue; const v = o.v; const s = typeof v === 'number' ? (o.t === 'yen' ? '¥' + Math.round(v).toLocaleString() : o.t === 'avg' ? '.000' : o.t === 'pct' ? '00.0%' : String(Math.round(v * 100) / 100)) : o.t === 'date' ? '2026/12/31' : String(v); w = Math.max(w, textW(s) + 1.5); }
      return Math.min(60, w);
    });
    const cols = `<cols><col min="1" max="1" width="3" customWidth="1"/>${widths.map((w, k) => `<col min="${k + 2}" max="${k + 2}" width="${w.toFixed(1)}" customWidth="1"/>`).join('')}</cols>`;
    const body = [`<row r="1" ht="20" customHeight="1"/>`, ...rows.map((r, i) => `<row r="${i + 2}">${r.map((c, k) => cellXml(`${colName(k + 1)}${i + 2}`, c)).join('')}</row>`)].join('');
    const merges = (sh.merges || []).length ? `<mergeCells count="${sh.merges.length}">${sh.merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : '';
    const pane = sh.freeze ? `<sheetViews><sheetView workbookViewId="0"><pane xSplit="${sh.freeze[1] || 0}" ySplit="${sh.freeze[0] || 0}" topLeftCell="${colName(sh.freeze[1] || 0)}${(sh.freeze[0] || 0) + 1}" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>` : '<sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews>';
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${pane}<sheetFormatPr defaultRowHeight="15"/>${cols}<sheetData>${body}</sheetData>${merges}<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/></worksheet>`;
  };
  const safeName = (s, used) => { let n = String(s).replace(/[\[\]:*?/\\]/g, '・').slice(0, 31) || 'Sheet'; let k = 2; const base = n; while (used.has(n)) n = `${base.slice(0, 28)}_${k++}`; used.add(n); return n; };
  const build = (sheets) => {
    const used = new Set();
    const list = sheets.map((s) => ({ ...s, name: safeName(s.name, used) }));
    const files = [
      { name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${list.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>` },
      { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
      { name: 'xl/workbook.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${list.map((s, i) => `<sheet name="${x(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
      { name: 'xl/_rels/workbook.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${list.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
      { name: 'xl/styles.xml', data: styles },
      ...list.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s) })),
    ];
    return zip(files);
  };
  const download = (blob, filename) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  };
  window.XlsxLite = { build, download, colName };
})();
