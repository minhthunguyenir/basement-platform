import { Injectable, Logger } from '@nestjs/common';

export type EmbeddingTaskType = 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY';

export const EMBEDDING_DIMENSIONS = 768;

export interface EmbeddingProviderConfig {
  model: string;
  apiKey: string;
  dimensions: number;
}

/** Giao diện provider: thêm provider mới (vd Hugging Face) bằng cách implement và đăng ký trong `createProvider`. */
export interface EmbeddingProvider {
  readonly name: string;
  embed(text: string, taskType: EmbeddingTaskType): Promise<number[]>;
}

export class EmbeddingHttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export class GeminiEmbeddingProvider implements EmbeddingProvider {
  readonly name = 'gemini';
  constructor(private readonly config: EmbeddingProviderConfig) {}

  async embed(text: string, taskType: EmbeddingTaskType): Promise<number[]> {
    const { model, apiKey, dimensions } = this.config;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:embedContent?key=${apiKey}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: `models/${model}`,
        content: { parts: [{ text }] },
        taskType,
        outputDimensionality: dimensions,
      }),
    });
    if (!res.ok) {
      throw new EmbeddingHttpError(res.status, `Gemini embedContent lỗi HTTP ${res.status}`);
    }
    const json = (await res.json()) as { embedding?: { values?: number[] } };
    const values = json.embedding?.values;
    if (!values || values.length !== dimensions) {
      throw new Error(`Gemini trả về vector không hợp lệ (len=${values?.length ?? 0}).`);
    }
    return values;
  }
}

export function createProvider(
  providerName: string,
  config: EmbeddingProviderConfig,
): EmbeddingProvider | null {
  switch (providerName) {
    case 'gemini':
      return new GeminiEmbeddingProvider(config);
    default:
      return null;
  }
}

export interface BookEmbeddingSource {
  title: string;
  authors?: string | null;
  language?: string | null;
  categories?: string[] | null;
  description?: string | null;
}

/** Chuỗi đầu vào giàu ngữ cảnh cho một đầu sách. */
export function buildBookEmbeddingText(book: BookEmbeddingSource): string {
  return `[Ngôn ngữ: ${book.language ?? ''}] ${book.title} - Tác giả: ${book.authors ?? ''} - Thể loại: ${(book.categories ?? []).join(', ')} - Nội dung: ${book.description ?? ''}`;
}

/** Chuyển vector số thành literal pgvector, vd `[0.1,0.2]`. */
export function toVectorLiteral(values: number[]): string {
  return `[${values.join(',')}]`;
}

@Injectable()
export class EmbeddingService {
  private readonly logger = new Logger(EmbeddingService.name);

  private getProvider(): EmbeddingProvider | null {
    const apiKey = process.env.EMBEDDING_API_KEY?.trim();
    if (!apiKey) return null;
    const providerName = (process.env.EMBEDDING_PROVIDER ?? 'gemini').trim().toLowerCase();
    const model = (process.env.EMBEDDING_MODEL ?? 'gemini-embedding-001').trim();
    return createProvider(providerName, { model, apiKey, dimensions: EMBEDDING_DIMENSIONS });
  }

  get isConfigured(): boolean {
    return this.getProvider() !== null;
  }

  buildBookText(book: BookEmbeddingSource): string {
    return buildBookEmbeddingText(book);
  }

  /** Trả về null (không throw) nếu thiếu cấu hình hoặc gọi API lỗi. */
  async embedText(
    text: string,
    taskType: EmbeddingTaskType = 'RETRIEVAL_DOCUMENT',
  ): Promise<number[] | null> {
    const provider = this.getProvider();
    if (!provider) {
      this.logger.warn('Thiếu/không hỗ trợ cấu hình EMBEDDING_* — bỏ qua tạo embedding.');
      return null;
    }
    try {
      return await provider.embed(text, taskType);
    } catch (err) {
      this.logger.warn(`Tạo embedding thất bại: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    }
  }
}
