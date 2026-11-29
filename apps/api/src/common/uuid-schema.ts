import { z } from 'zod';
import { isUuid } from './uuid';

/** UUID 36 ký tự hex đúng dạng, không ép variant/version RFC 4122 (zod v4 `.uuid()` từ chối UUID seed / MD5). */
export const uuidSchema = z.string().refine(isUuid, { message: 'Mã định danh (UUID) không hợp lệ' });
