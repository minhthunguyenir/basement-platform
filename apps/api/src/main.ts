import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureApp(app);

  // Cấu hình Swagger Documentation
  const swaggerConfig = new DocumentBuilder()
    .setTitle('Basement Platform API')
    .setDescription('Tài liệu đặc tả API cho hệ sinh thái Basement Platform (Monorepo)')
    .setVersion('1.0')
    .addTag('health', 'Endpoints kiểm tra sức khỏe hệ thống, kết nối cơ sở dữ liệu và Row-Level Security')
    .addTag('auth', 'Đăng nhập và thông tin người dùng hiện tại')
    .addTag('occupancy', 'Số chỗ trống công khai; cập nhật tức thì qua Socket.IO namespace /occupancy')
    .addTag('seat-sessions', 'Check-in/check-out tại quầy (nhân viên)')
    .addTag('branches', 'Chi nhánh: xem công khai; chủ chuỗi thêm/khóa; quản lý sửa chi nhánh mình')
    .addTag('customers', 'Tài khoản khách tạo tại quầy (nhân viên), không có đăng ký công khai')
    .addTag('accounts', 'Tài khoản nhân viên, vai trò, khóa và đặt lại mật khẩu')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  const port = process.env.PORT ?? 3001;
  await app.listen(process.env.PORT ?? 3001);
  console.log(`Application is running on: http://localhost:${port}`);
  console.log(`Swagger documentation available at: http://localhost:${port}/api/docs`);
}
void bootstrap();
