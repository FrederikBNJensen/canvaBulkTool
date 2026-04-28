import ExcelJS from 'exceljs';

const COLUMNS = [
  { header: 'Filename', key: 'filename', width: 32 },
  { header: 'Status', key: 'status', width: 10 },
  { header: 'Edit URL', key: 'editUrl', width: 70 },
  { header: 'View URL', key: 'viewUrl', width: 70 },
  { header: 'Design ID', key: 'designId', width: 18 },
  { header: 'Asset ID', key: 'assetId', width: 18 },
  { header: 'Width', key: 'width', width: 8 },
  { header: 'Height', key: 'height', width: 8 },
  { header: 'Uploaded At', key: 'uploadedAt', width: 22 },
  { header: 'Error', key: 'error', width: 50 },
];

export async function writeWorkbook(rows, outPath) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'canva-tool';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Links');
  sheet.columns = COLUMNS;
  sheet.views = [{ state: 'frozen', ySplit: 1 }];

  sheet.getRow(1).font = { bold: true };

  for (const row of rows) {
    const added = sheet.addRow({
      filename: row.filename,
      status: row.status,
      editUrl: row.editUrl ?? '',
      viewUrl: row.viewUrl ?? '',
      designId: row.designId ?? '',
      assetId: row.assetId ?? '',
      width: row.width ?? '',
      height: row.height ?? '',
      uploadedAt: row.uploadedAt ?? '',
      error: row.error ?? '',
    });

    if (row.editUrl) {
      const cell = added.getCell('editUrl');
      cell.value = { text: row.editUrl, hyperlink: row.editUrl };
      cell.font = { color: { argb: 'FF0563C1' }, underline: true };
    }
    if (row.viewUrl) {
      const cell = added.getCell('viewUrl');
      cell.value = { text: row.viewUrl, hyperlink: row.viewUrl };
      cell.font = { color: { argb: 'FF0563C1' }, underline: true };
    }
  }

  await workbook.xlsx.writeFile(outPath);
}
