import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import {
  extractYouTubeVideoId,
  assertSafePublicUrl,
  processQuizContexts,
} from '@/lib/contextProcessor';
import { normalizeBufferAttachment } from '@/lib/ai/files';

describe('contextProcessor & file normalization', () => {
  describe('extractYouTubeVideoId', () => {
    it('extracts 11-char IDs from standard, short, shorts, and live URLs', () => {
      expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe(
        'dQw4w9WgXcQ'
      );
      expect(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ?t=12')).toBe('dQw4w9WgXcQ');
      expect(extractYouTubeVideoId('https://www.youtube.com/shorts/abcDEF12345')).toBe(
        'abcDEF12345'
      );
      expect(extractYouTubeVideoId('https://m.youtube.com/live/xyz_123-890')).toBe('xyz_123-890');
    });

    it('returns null for non-YouTube or invalid URLs', () => {
      expect(extractYouTubeVideoId('https://vimeo.com/123456')).toBeNull();
      expect(extractYouTubeVideoId('not-a-url')).toBeNull();
    });
  });

  describe('assertSafePublicUrl', () => {
    it('rejects localhost, private IPs, metadata IPs, and non-HTTP protocols', async () => {
      await expect(assertSafePublicUrl('http://localhost:3000/test')).rejects.toThrow();
      await expect(assertSafePublicUrl('http://127.0.0.1/admin')).rejects.toThrow();
      await expect(assertSafePublicUrl('http://169.254.169.254/latest/meta-data')).rejects.toThrow();
      await expect(assertSafePublicUrl('http://10.0.0.1/internal')).rejects.toThrow();
      await expect(assertSafePublicUrl('ftp://example.com/file.txt')).rejects.toThrow();
    });
  });

  describe('normalizeBufferAttachment', () => {
    it('extracts plain text, markdown, and CSV files', async () => {
      const md = await normalizeBufferAttachment({
        buffer: Buffer.from('# Topic\n- Item A\n- Item B', 'utf8'),
        name: 'notes.md',
        mimeType: '',
      });
      expect(md.isText).toBe(true);
      expect(md.extractedText).toContain('# Topic');

      const csv = await normalizeBufferAttachment({
        buffer: Buffer.from('name,score\nAlice,95\nBob,88', 'utf8'),
        name: 'grades.csv',
        mimeType: 'text/csv',
      });
      expect(csv.isText).toBe(true);
      expect(csv.extractedText).toContain('Alice,95');
    });

    it('extracts spreadsheet sheets from XLSX buffers', async () => {
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet([
        ['Concept', 'Definition'],
        ['OSI Model', '7-layer networking abstraction'],
      ]);
      XLSX.utils.book_append_sheet(wb, ws, 'Networking');
      const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

      const result = await normalizeBufferAttachment({
        buffer,
        name: 'study.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      expect(result.isText).toBe(true);
      expect(result.extractedText).toContain('Sheet: Networking');
      expect(result.extractedText).toContain('OSI Model');
    });
  });

  describe('processQuizContexts', () => {
    it('combines text and markdown contexts into combinedContextText', async () => {
      const { combinedContextText, mediaFiles } = await processQuizContexts({
        contexts: [
          { type: 'text', label: 'Intro', content: 'Photosynthesis converts light to energy.' },
          { type: 'markdown', label: 'Details', content: '## Stages\n- Light reactions\n- Calvin cycle' },
        ],
        uploadedFiles: [],
      });

      expect(mediaFiles).toEqual([]);
      expect(combinedContextText).toContain('Intro');
      expect(combinedContextText).toContain('Photosynthesis converts light to energy.');
      expect(combinedContextText).toContain('Calvin cycle');
    });
  });
});
