import { Router } from 'express';
import { Document, Packer, Paragraph, TextRun, HeadingLevel } from 'docx';
import PDFDocument from 'pdfkit';

export const exportDocumentRouter = Router();

exportDocumentRouter.post('/export-document', async (req, res) => {
  try {
    const body = (req.body ?? {}) as {
      title?: string;
      content?: string;
      format?: 'docx' | 'pdf';
    };

    const content = (body.content ?? '').trim();
    const format = body.format === 'pdf' ? 'pdf' : 'docx';
    const rawTitle = (body.title ?? 'BriefReady_Updated_Brief').trim();
    const safeFilename = rawTitle.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'BriefReady_Updated_Brief';

    if (!content) {
      res.status(400).json({ error: 'Document content is empty.' });
      return;
    }

    const lines = content.split(/\r?\n/);

    if (format === 'docx') {
      const children = [
        new Paragraph({
          text: rawTitle,
          heading: HeadingLevel.HEADING_1,
          spacing: { after: 200 },
        }),
        ...lines.map((line) => {
          const isHeader = line.startsWith('#') || line.startsWith('---');
          return new Paragraph({
            children: [
              new TextRun({
                text: line.replace(/^#+\s*/, ''),
                bold: isHeader,
                size: isHeader ? 24 : 21,
              }),
            ],
            spacing: { after: 100 },
          });
        }),
      ];

      const doc = new Document({ sections: [{ properties: {}, children }] });
      const buffer = await Packer.toBuffer(doc);

      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      );
      res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}.docx"`);
      res.send(buffer);
      return;
    }

    // PDF export
    const doc = new PDFDocument({ margin: 48, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => {
      const pdfBuffer = Buffer.concat(chunks);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}.pdf"`);
      res.send(pdfBuffer);
    });

    const pageWidth = doc.page.width - 96;
    doc.fillColor('#131314').font('Helvetica-Bold').fontSize(16).text(rawTitle, {
      width: pageWidth,
    });
    doc.moveDown(0.75);

    for (const line of lines) {
      if (doc.y > doc.page.height - 64) {
        doc.addPage();
      }
      if (!line.trim()) {
        doc.moveDown(0.4);
        continue;
      }
      const isHeading = line.startsWith('#') || line.startsWith('---');
      doc
        .fillColor(isHeading ? '#131314' : '#27272A')
        .font(isHeading ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(isHeading ? 11.5 : 10)
        .text(line.replace(/^#+\s*/, ''), { width: pageWidth, lineGap: 2 });
    }

    doc.end();
  } catch (err) {
    console.error('Export document error:', err);
    const message = err instanceof Error ? err.message : 'Failed to export document.';
    res.status(500).json({ error: message });
  }
});
