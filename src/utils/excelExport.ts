import * as XLSX from 'xlsx';

export interface ExcelSheetDefinition {
  sheetName: string;
  headers: string[];
  rows: (string | number)[][];
}

function computeColumnWidths(headers: string[], rows: (string | number)[][]) {
  return headers.map((header, colIdx) => {
    let maxLen = String(header).length;
    for (let r = 0; r < rows.length; r++) {
      const val = rows[r]?.[colIdx];
      const len = val !== undefined && val !== null ? String(val).length : 0;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.min(48, Math.max(12, maxLen + 5)) };
  });
}

export function exportWorkbookToExcel(
  filename: string,
  sheets: ExcelSheetDefinition[]
): void {
  const wb = XLSX.utils.book_new();

  sheets.forEach((sheet) => {
    const aoa: (string | number)[][] = [sheet.headers, ...sheet.rows];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = computeColumnWidths(sheet.headers, sheet.rows);
    ws['!views'] = [{ rightToLeft: true }];

    const safeName = sheet.sheetName.slice(0, 31).replace(/[\\/?*[\]:]/g, ' ');
    XLSX.utils.book_append_sheet(wb, ws, safeName || 'گزارش');
  });

  const finalName = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  XLSX.writeFile(wb, finalName, { compression: true });
}
