import { strToU8, zipSync } from 'fflate';
import { colName, isLink, xmlEscape, type Cell, type RowStyle, type Sheet, type Workbook } from './workbook';

/** Minimal Office Open XML (.xlsx) writer: inline strings, bold/filled header, frozen panes, filters. */

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS_MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const NS_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const NS_PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';

// cellXfs indices, see STYLES below
const XF: Record<RowStyle | 'default' | 'link', number> = { default: 0, header: 1, title: 2, section: 3, link: 4 };

const STYLES = `${XML}<styleSheet xmlns="${NS_MAIN}">
<fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="15"/><name val="Calibri"/></font><font><u/><sz val="11"/><color rgb="FF0563C1"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE9E4D8"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border/><border><bottom style="thin"><color rgb="FF1F2A26"/></bottom></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

function cellXml(value: Cell, ref: string, s: number): string {
  const style = s ? ` s="${s}"` : '';
  if (value === null || value === '') return s ? `<c r="${ref}"${style}/>` : '';
  if (typeof value === 'number') return `<c r="${ref}"${style}><v>${value}</v></c>`;
  if (typeof value === 'boolean') return `<c r="${ref}"${style} t="b"><v>${value ? 1 : 0}</v></c>`;
  if (isLink(value)) return `<c r="${ref}" s="${XF.link}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(value.text)}</t></is></c>`;
  return `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
}

const filterRef = (sheet: Sheet) => {
  const start = (sheet.filterFromRow ?? 0) + 1;
  const end = Math.max(sheet.rows.length, start + 1);
  return `A${start}:${colName(sheet.widths.length - 1)}${end}`;
};

/** Cells holding links, in order; each gets a relationship rId1, rId2… in the sheet's rels file. */
const sheetLinks = (sheet: Sheet) =>
  sheet.rows.flatMap((row, r) => row.cells.flatMap((v, c) => (isLink(v) ? [{ ref: `${colName(c)}${r + 1}`, href: v.href }] : [])));

function sheetXml(sheet: Sheet, rtl: boolean): string {
  const pane = sheet.freezeRows
    ? `<pane ySplit="${sheet.freezeRows}" topLeftCell="A${sheet.freezeRows + 1}" activePane="bottomLeft" state="frozen"/>`
    : '';
  const cols = sheet.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
  const rows = sheet.rows
    .map((row, r) => {
      const s = XF[row.style ?? 'default'];
      const cells = row.cells.map((v, c) => cellXml(v, `${colName(c)}${r + 1}`, s)).join('');
      return `<row r="${r + 1}">${cells}</row>`;
    })
    .join('');
  const filter = sheet.filterFromRow !== undefined ? `<autoFilter ref="${filterRef(sheet)}"/>` : '';
  const links = sheetLinks(sheet);
  const hyperlinks = links.length ? `<hyperlinks>${links.map((l, i) => `<hyperlink ref="${l.ref}" r:id="rId${i + 1}"/>`).join('')}</hyperlinks>` : '';
  return `${XML}<worksheet xmlns="${NS_MAIN}" xmlns:r="${NS_REL}"><sheetViews><sheetView workbookViewId="0"${rtl ? ' rightToLeft="1"' : ''}>${pane}</sheetView></sheetViews><cols>${cols}</cols><sheetData>${rows}</sheetData>${filter}${hyperlinks}</worksheet>`;
}

export function writeXlsx(wb: Workbook): Uint8Array {
  const sheets = wb.sheets;
  const quoted = (n: string) => `'${n.replace(/'/g, "''")}'`;
  const definedNames = sheets
    .map((s, i) =>
      s.filterFromRow === undefined
        ? ''
        : `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${xmlEscape(quoted(s.name))}!${filterRef(s).replace(/([A-Z]+)(\d+)/g, '$$$1$$$2')}</definedName>`,
    )
    .join('');

  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(
      `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
        `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
        sheets
          .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
          .join('') +
        `</Types>`,
    ),
    '_rels/.rels': strToU8(
      `${XML}<Relationships xmlns="${NS_PKG_REL}"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    'xl/workbook.xml': strToU8(
      `${XML}<workbook xmlns="${NS_MAIN}" xmlns:r="${NS_REL}"><sheets>` +
        sheets.map((s, i) => `<sheet name="${xmlEscape(s.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
        `</sheets>${definedNames ? `<definedNames>${definedNames}</definedNames>` : ''}</workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      `${XML}<Relationships xmlns="${NS_PKG_REL}">` +
        sheets
          .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
          .join('') +
        `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        `</Relationships>`,
    ),
    'xl/styles.xml': strToU8(STYLES),
  };
  sheets.forEach((s, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(s, !!wb.rtl));
    const links = sheetLinks(s);
    if (links.length)
      files[`xl/worksheets/_rels/sheet${i + 1}.xml.rels`] = strToU8(
        `${XML}<Relationships xmlns="${NS_PKG_REL}">` +
          links
            .map((l, j) => `<Relationship Id="rId${j + 1}" Type="${NS_REL}/hyperlink" Target="${xmlEscape(l.href)}" TargetMode="External"/>`)
            .join('') +
          `</Relationships>`,
      );
  });
  return zipSync(files, { level: 6 });
}
