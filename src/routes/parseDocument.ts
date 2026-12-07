import { Router } from 'express';
import multer from 'multer';
import mammoth from 'mammoth';
import { extractText } from 'unpdf';

export const parseDocumentRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

parseDocumentRouter.post('/parse-document', upload.single('file'), async (req, res) => {
  try {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'No file uploaded.' });
      return;
    }

    const name = file.originalname || 'document';
    const ext = name.split('.').pop()?.toLowerCase() ?? '';
    let text = '';

    if (ext === 'md' || ext === 'markdown' || ext === 'txt' || ext === 'csv') {
      text = file.buffer.toString('utf8');
    } else if (ext === 'docx') {
      const result = await mammoth.extractRawText({ buffer: file.buffer });
      text = result.value;
    } else if (ext === 'pdf') {
      const result = await extractText(new Uint8Array(file.buffer), { mergePages: true });
      text = Array.isArray(result.text) ? result.text.join('\n') : result.text;
    } else {
      res.status(400).json({
        error: 'Unsupported file type. Please upload a .docx, .pdf, .md, .txt, or .csv file.',
      });
      return;
    }

    const cleaned = text.replace(/\r\n/g, '\n').trim();
    if (!cleaned) {
      res.status(400).json({ error: 'The uploaded document appears to be empty or image-only.' });
      return;
    }

    res.json({
      filename: name,
      text: cleaned,
      charCount: cleaned.length,
    });
  } catch (err) {
    console.error('Parse document error:', err);
    const message = err instanceof Error ? err.message : 'Failed to parse document.';
    res.status(500).json({ error: message });
  }
});
