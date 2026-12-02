import * as path from 'node:path';
import * as dotenv from 'dotenv';
import { Client } from 'pg';
import {
  buildBookEmbeddingText,
  createProvider,
  EMBEDDING_DIMENSIONS,
  EmbeddingHttpError,
  toVectorLiteral,
} from '../src/books/embedding.service';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const REQUEST_DELAY_MS = 750;
const MAX_RETRIES = 3;

interface BookRow {
  id: string;
  title: string;
  authors: string | null;
  language: string | null;
  categories: string[] | null;
  description: string | null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function embedWithRetry(
  embedFn: (text: string) => Promise<number[]>,
  text: string,
): Promise<number[]> {
  for (let attempt = 1; attempt <= MAX_RETRIES + 1; attempt++) {
    try {
      return await embedFn(text);
    } catch (err) {
      const isRateLimit = err instanceof EmbeddingHttpError && err.status === 429;
      if (isRateLimit && attempt <= MAX_RETRIES) {
        const waitMs = 2000 * Math.pow(2, attempt - 1);
        console.warn(`  [429] Chạm giới hạn tốc độ, thử lại lần ${attempt}/${MAX_RETRIES} sau ${waitMs}ms...`);
        await sleep(waitMs);
        continue;
      }
      throw err;
    }
  }
  throw new Error('Hết số lần thử lại tạo embedding.');
}

async function main() {
  const dbUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!dbUrl) {
    throw new Error('Thiếu DIRECT_URL hoặc DATABASE_URL trong apps/api/.env');
  }

  const apiKey = process.env.EMBEDDING_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('Thiếu EMBEDDING_API_KEY trong apps/api/.env');
  }

  const providerName = (process.env.EMBEDDING_PROVIDER ?? 'gemini').trim().toLowerCase();
  const model = (process.env.EMBEDDING_MODEL ?? 'gemini-embedding-001').trim();
  const provider = createProvider(providerName, {
    model,
    apiKey,
    dimensions: EMBEDDING_DIMENSIONS,
  });

  if (!provider) {
    throw new Error(`EMBEDDING_PROVIDER không được hỗ trợ: ${providerName}`);
  }

  const client = new Client({ connectionString: dbUrl });
  await client.connect();

  try {
    const { rows } = await client.query<BookRow>(
      `SELECT id::text AS id, title, authors, language, categories, description
       FROM books
       WHERE embedding IS NULL AND deleted_at IS NULL
       ORDER BY created_at ASC, id ASC`,
    );

    const total = rows.length;
    if (total === 0) {
      console.log('Tất cả đầu sách đã có embedding, không cần xử lý thêm.');
      return;
    }

    console.log(
      `Tìm thấy ${total} đầu sách chưa có embedding. Bắt đầu sinh vector với ${providerName}/${model} (${EMBEDDING_DIMENSIONS}d)...`,
    );

    let succeeded = 0;
    let failed = 0;

    for (let i = 0; i < total; i++) {
      const book = rows[i];
      const text = buildBookEmbeddingText(book);

      try {
        const vector = await embedWithRetry(
          (input) => provider.embed(input, 'RETRIEVAL_DOCUMENT'),
          text,
        );
        const literal = toVectorLiteral(vector);

        await client.query(
          'UPDATE books SET embedding = $1::vector WHERE id::text = $2',
          [literal, book.id],
        );

        succeeded += 1;
        console.log(`[${i + 1}/${total}] Đã tạo embedding cho "${book.title}"`);
      } catch (err) {
        failed += 1;
        const message = err instanceof Error ? err.message : String(err);
        console.error(`[${i + 1}/${total}] Lỗi tạo embedding cho "${book.title}": ${message}`);
      }

      if (i < total - 1) {
        await sleep(REQUEST_DELAY_MS);
      }
    }

    console.log(`Hoàn tất: ${succeeded}/${total} thành công, ${failed} thất bại.`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('Lỗi thực thi embed-books:', err);
  process.exit(1);
});
