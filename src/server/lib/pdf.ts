import PDFDocument from 'pdfkit';
import type { ReportResult } from './reports';

export function generateReportPdfBuffer(report: ReportResult): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4', layout: 'landscape' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header
    doc.rect(0, 0, doc.page.width, 72).fill('#1e1b4b');
    doc.fillColor('#ffffff').fontSize(20).font('Helvetica-Bold').text('EduIntelligence AI', 40, 20);
    doc.fillColor('#c7d2fe').fontSize(11).font('Helvetica').text(report.title, 40, 44);
    doc
      .fillColor('#e0e7ff')
      .fontSize(9)
      .text(`Generated: ${new Date(report.generatedAt).toLocaleString()}`, doc.page.width - 260, 28, {
        width: 220,
        align: 'right',
      });

    doc.moveDown(2.5);
    doc.y = 92;

    // Summary metrics row
    doc.fillColor('#0f172a').fontSize(10).font('Helvetica-Bold').text('Summary Metrics', 40, doc.y);
    doc.moveDown(0.4);
    const summaryText = report.summary.map((s) => `${s.label}: ${s.value}`).join('   |   ');
    doc.fillColor('#334155').fontSize(9).font('Helvetica').text(summaryText, 40, doc.y);
    doc.moveDown(1);

    // Table
    const colCount = Math.max(1, report.columns.length);
    const tableWidth = doc.page.width - 80;
    const colWidth = tableWidth / colCount;

    const drawHeader = (y: number) => {
      doc.rect(40, y, tableWidth, 22).fill('#eef2ff');
      doc.fillColor('#312e81').fontSize(8).font('Helvetica-Bold');
      report.columns.forEach((col, i) => {
        doc.text(col.label, 44 + i * colWidth, y + 6, {
          width: colWidth - 8,
          ellipsis: true,
        });
      });
      return y + 24;
    };

    let y = drawHeader(doc.y);
    doc.font('Helvetica').fontSize(7.5);

    for (let rIdx = 0; rIdx < report.rows.length; rIdx += 1) {
      if (y > doc.page.height - 60) {
        doc.addPage();
        y = drawHeader(40);
        doc.font('Helvetica').fontSize(7.5);
      }
      if (rIdx % 2 === 1) {
        doc.rect(40, y - 2, tableWidth, 18).fill('#f8fafc');
      }
      doc.fillColor('#1e293b');
      report.columns.forEach((col, i) => {
        const val = report.rows[rIdx][col.key];
        doc.text(val === null || val === undefined ? '—' : String(val), 44 + i * colWidth, y + 2, {
          width: colWidth - 8,
          ellipsis: true,
        });
      });
      y += 18;
    }

    if (report.rows.length === 0) {
      doc.fillColor('#64748b').fontSize(9).text('No matching records found for the selected filters.', 44, y + 8);
    }

    doc.end();
  });
}

export function generateCertificatePdfBuffer(params: {
  studentName: string;
  courseCode: string;
  courseTitle: string;
  certificateCode: string;
  completionPercent: number;
  issuedAt: Date;
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4', layout: 'landscape' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const w = doc.page.width;
    const h = doc.page.height;

    // Decorative borders
    doc.rect(20, 20, w - 40, h - 40).lineWidth(3).stroke('#312e81');
    doc.rect(30, 30, w - 60, h - 60).lineWidth(1).stroke('#6366f1');

    // Header band
    doc.fillColor('#312e81').fontSize(14).font('Helvetica-Bold').text('EDUINTELLIGENCE AI', 0, 82, {
      align: 'center',
    });
    doc.fillColor('#6366f1').fontSize(11).font('Helvetica').text('CERTIFICATE OF COMPLETION', 0, 108, {
      align: 'center',
    });

    doc.fillColor('#475569').fontSize(13).font('Helvetica').text('This is proudly presented to', 0, 175, {
      align: 'center',
    });

    doc.fillColor('#0f172a').fontSize(34).font('Helvetica-Bold').text(params.studentName, 40, 210, {
      align: 'center',
      width: w - 80,
    });

    doc
      .moveTo(w / 2 - 160, 260)
      .lineTo(w / 2 + 160, 260)
      .lineWidth(1.5)
      .stroke('#6366f1');

    doc.fillColor('#334155').fontSize(13).font('Helvetica').text('for successfully completing the course', 0, 285, {
      align: 'center',
    });

    doc
      .fillColor('#1e1b4b')
      .fontSize(22)
      .font('Helvetica-Bold')
      .text(`${params.courseCode} — ${params.courseTitle}`, 60, 320, {
        align: 'center',
        width: w - 120,
      });

    doc
      .fillColor('#059669')
      .fontSize(12)
      .font('Helvetica-Bold')
      .text(`Completion Rate: ${Math.round(params.completionPercent)}%`, 0, 370, {
        align: 'center',
      });

    doc
      .fillColor('#64748b')
      .fontSize(10)
      .font('Helvetica')
      .text(`Issued: ${params.issuedAt.toISOString().slice(0, 10)}`, 90, h - 105);

    doc
      .fillColor('#64748b')
      .fontSize(10)
      .font('Helvetica')
      .text(`Certificate ID: ${params.certificateCode}`, w - 340, h - 105, {
        width: 250,
        align: 'right',
      });

    doc.end();
  });
}
