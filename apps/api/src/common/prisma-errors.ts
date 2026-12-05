import { Prisma } from '@prisma/client';

/**
 * Lỗi vi phạm unique (SQLSTATE 23505): P2002 khi qua Prisma Client, P2010 khi qua $queryRaw
 * (vd. gọi hàm app.register_customer()).
 */
export function isUniqueViolation(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) {
    return false;
  }
  if (error.code === 'P2002') {
    return true;
  }
  const meta = error.meta as { code?: unknown } | undefined;
  return error.code === 'P2010' && meta?.code === '23505';
}
