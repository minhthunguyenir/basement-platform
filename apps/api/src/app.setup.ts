import { type INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';

/** Cấu hình dùng chung cho main.ts và test tích hợp, để test chạy đúng như production. */
export function configureApp(app: INestApplication): void {
  app.enableCors();
  // Render gửi SIGTERM khi deploy lại: đóng gọn kết nối DB, Redis và WebSocket.
  app.enableShutdownHooks();
  // Kiểm tra dữ liệu vào bằng Zod: chỉ áp dụng cho tham số khai báo `{ schema }`, ví dụ @Body({ schema }).
  app.useGlobalPipes(new StandardSchemaValidationPipe());
}
