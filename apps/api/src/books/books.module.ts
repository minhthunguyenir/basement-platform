import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BooksController } from './books.controller';
import { EmbeddingService } from './embedding.service';
import { BooksService } from './books.service';

@Module({
  imports: [AuthModule],
  controllers: [BooksController],
  providers: [BooksService, EmbeddingService],
  exports: [BooksService, EmbeddingService],
})
export class BooksModule {}