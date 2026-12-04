import { strToU8, zipSync } from 'fflate';
import { colName, isLink, xmlEscape, type Cell, type RowStyle, type Sheet, type Workbook } from './workbook';

/** Minimal OpenDocument Spreadsheet (.ods) writer: styled header, column widths, frozen rows, filters. */

const XML = '<?xml version="1.0" encoding="UTF-8"?>\n';
const NS = [
  'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"',
  'xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"',
  'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"',
  'xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"',
  'xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"',
  'xmlns:config="urn:oasis:names:tc:opendocument:xmlns:config:1.0"',
  'xmlns:xlink="http://www.w3.org/1999/xlink"',
].join(' ');

const CELL_STYLE: Record<RowStyle, string> = { header: 'ceHeader', title: 'ceTitle', section: 'ceSection' };

const AUTO_STYLES = `<office:automatic-styles>
<style:style style:name="ceHeader" style:family="table-cell"><style:table-cell-properties fo:background-color="#e9e4d8" fo:border-bottom="0.5pt solid #1f2a26"/><style:text-properties fo:font-weight="bold"/></style:style>
<style:style style:name="ceTitle" style:family="table-cell"><style:text-properties fo:font-weight="bold" fo:font-size="15pt"/></style:style>
<style:style style:name="ceSection" style:family="table-cell"><style:text-properties fo:font-weight="bold"/></style:style>
<style:style style:name="ta1" style:family="table"><style:table-properties table:display="true" style:writing-mode="WRITING_MODE"/></style:style>
COLS
</office:automatic-styles>`;

/** Approximate Excel character width → centimetres. */
const cm = (chars: number) => `${(chars * 0.19 + 0.2).toFixed(2)}cm`;

function cellXml(value: Cell, style?: RowStyle): string {
  const s = style ? ` table:style-name="${CELL_STYLE[style]}"` : '';
  if (value === null || value === '') return `<table:table-cell${s}/>`;
  if (typeof value === 'number') return `<table:table-cell${s} office:value-type="float" office:value="${value}"><text:p>${value}</text:p></table:table-cell>`;
  if (isLink(value))
    return `<table:table-cell${s} office:value-type="string"><text:p><text:a xlink:type="simple" xlink:href="${xmlEscape(value.href)}">${xmlEscape(value.text)}</text:a></text:p></table:table-cell>`;
  if (typeof value === 'boolean')
    return `<table:table-cell${s} office:value-type="boolean" office:boolean-value="${value}"><text:p>${value ? 'TRUE' : 'FALSE'}</text:p></table:table-cell>`;
  return `<table:table-cell${s} office:value-type="string"><text:p>${xmlEscape(value)}</text:p></table:table-cell>`;
}

const tableName = (s: Sheet) => xmlEscape(s.name.slice(0, 31));
const quotedName = (s: Sheet) => `'${s.name.slice(0, 31).replace(/'/g, "''")}'`;

function tableXml(sheet: Sheet, sheetIndex: number): string {
  const cols = sheet.widths.map((_, i) => `<table:table-column table:style-name="co${sheetIndex}_${i}"/>`).join('');
  const header = sheet.freezeRows ? sheet.rows.slice(0, sheet.freezeRows) : [];
  const body = sheet.rows.slice(header.length);
  const rowXml = (r: (typeof sheet.rows)[number]) =>
    `<table:table-row>${r.cells.length ? r.cells.map((c) => cellXml(c, r.style)).join('') : '<table:table-cell/>'}</table:table-row>`;
  const headerXml = header.length ? `<table:table-header-rows>${header.map(rowXml).join('')}</table:table-header-rows>` : '';
  return `<table:table table:name="${tableName(sheet)}" table:style-name="ta1">${cols}${headerXml}${body.map(rowXml).join('')}</table:table>`;
}

function filterRange(sheet: Sheet): string {
  const start = (sheet.filterFromRow ?? 0) + 1;
  const end = Math.max(sheet.rows.length, start + 1);
  const n = xmlEscape(quotedName(sheet));
  return `${n}.A${start}:${n}.${colName(sheet.widths.length - 1)}${end}`;
}

function settingsXml(wb: Workbook): string {
  const tables = wb.sheets
    .filter((s) => s.freezeRows)
    .map(
      (s) => `<config:config-item-map-entry config:name="${tableName(s)}">
<config:config-item config:name="VerticalSplitMode" config:type="short">2</config:config-item>
<config:config-item config:name="VerticalSplitPosition" config:type="int">${s.freezeRows}</config:config-item>
<config:config-item config:name="ActiveSplitRange" config:type="short">2</config:config-item>
<config:config-item config:name="PositionTop" config:type="int">0</config:config-item>
<config:config-item config:name="PositionBottom" config:type="int">${s.freezeRows}</config:config-item>
</config:config-item-map-entry>`,
    )
    .join('');
  return `${XML}<office:document-settings ${NS} office:version="1.3"><office:settings><config:config-item-set config:name="ooo:view-settings"><config:config-item-map-indexed config:name="Views"><config:config-item-map-entry><config:config-item-map-named config:name="Tables">${tables}</config:config-item-map-named></config:config-item-map-entry></config:config-item-map-indexed></config:config-item-set></office:settings></office:document-settings>`;
}

export function writeOds(wb: Workbook): Uint8Array {
  const colStyles = wb.sheets
    .flatMap((s, si) =>
      s.widths.map(
        (w, i) => `<style:style style:name="co${si}_${i}" style:family="table-column"><style:table-column-properties style:column-width="${cm(w)}"/></style:style>`,
      ),
    )
    .join('');
  const ranges = wb.sheets
    .map((s, i) =>
      s.filterFromRow === undefined
        ? ''
        : `<table:database-range table:name="__Anonymous_Sheet_DB__${i}" table:target-range-address="${filterRange(s)}" table:display-filter-buttons="true"/>`,
    )
    .join('');

  const content =
    `${XML}<office:document-content ${NS} office:version="1.3">` +
    AUTO_STYLES.replace('COLS', colStyles).replace('WRITING_MODE', wb.rtl ? 'rl-tb' : 'lr-tb') +
    `<office:body><office:spreadsheet>` +
    wb.sheets.map(tableXml).join('') +
    (ranges ? `<table:database-ranges>${ranges}</table:database-ranges>` : '') +
    `</office:spreadsheet></office:body></office:document-content>`;

  const manifest =
    `${XML}<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3">` +
    `<manifest:file-entry manifest:full-path="/" manifest:version="1.3" manifest:media-type="application/vnd.oasis.opendocument.spreadsheet"/>` +
    `<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>` +
    `<manifest:file-entry manifest:full-path="settings.xml" manifest:media-type="text/xml"/>` +
    `</manifest:manifest>`;

  // The "mimetype" entry must come first and be stored uncompressed.
  return zipSync({
    mimetype: [strToU8('application/vnd.oasis.opendocument.spreadsheet'), { level: 0 }],
    'content.xml': strToU8(content),
    'settings.xml': strToU8(settingsXml(wb)),
    'META-INF/manifest.xml': strToU8(manifest),
  });
}
