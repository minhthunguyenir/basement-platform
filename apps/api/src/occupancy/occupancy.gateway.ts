import { Logger, type OnModuleDestroy } from '@nestjs/common';
import {
  type OnGatewayConnection,
  type OnGatewayInit,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Subscription } from 'rxjs';
import type { Namespace, Socket } from 'socket.io';
import { defaultOrganizationId } from '../auth/default-organization';
import { OccupancyService } from './occupancy.service';
import { toPublicOccupancy } from './occupancy.types';

/** Tên sự kiện server gửi xuống: nội dung là PublicOccupancy. */
export const OCCUPANCY_EVENT = 'occupancy';

/** Trần số kết nối của namespace, để trang công khai không làm đầy RAM (Render Free 512 MB). */
export const MAX_OCCUPANCY_CONNECTIONS = 500;

const roomOf = (organizationId: string) => `org:${organizationId}`;

/**
 * WebSocket công khai cho số chỗ trống: `io(API_URL + '/occupancy', { transports: ['websocket'] })`.
 * - Không cần đăng nhập. Tổ chức do server chọn (DEFAULT_ORGANIZATION_ID, giống REST khi chưa
 *   đăng nhập); client không chọn được tổ chức.
 * - Vừa nối: nhận ngay số hiện tại (từ bộ đệm). Sau đó nhận mỗi khi số chỗ đổi.
 *   Nối lại sau khi mất kết nối cũng nhận lại số hiện tại, nên không lệch.
 * - Chỉ một chiều: không có handler nào cho tin client gửi lên.
 * - Chỉ dùng transport websocket (không long-polling), vì long-polling cần sticky session khi
 *   chạy nhiều instance.
 */
@WebSocketGateway({
  namespace: '/occupancy',
  cors: { origin: '*' },
  transports: ['websocket'],
  serveClient: false,
  maxHttpBufferSize: 1024,
})
export class OccupancyGateway implements OnGatewayInit, OnGatewayConnection, OnModuleDestroy {
  private readonly logger = new Logger(OccupancyGateway.name);
  private subscription?: Subscription;

  @WebSocketServer()
  private readonly server: Namespace;

  constructor(private readonly occupancy: OccupancyService) {}

  afterInit(): void {
    this.subscription = this.occupancy.changes$.subscribe((snapshot) => {
      this.server.to(roomOf(snapshot.organizationId)).emit(OCCUPANCY_EVENT, toPublicOccupancy(snapshot));
    });
  }

  async handleConnection(client: Socket): Promise<void> {
    if (this.server.sockets.size > MAX_OCCUPANCY_CONNECTIONS) {
      client.disconnect(true);
      return;
    }
    try {
      const organizationId = defaultOrganizationId();
      await client.join(roomOf(organizationId));
      client.emit(OCCUPANCY_EVENT, toPublicOccupancy(await this.occupancy.getSnapshot(organizationId)));
    } catch (error) {
      // Vẫn giữ kết nối: client sẽ nhận số ở lần thay đổi kế tiếp.
      this.logger.warn(`Không gửi được số chỗ cho client mới: ${(error as Error).message}`);
    }
  }

  onModuleDestroy(): void {
    this.subscription?.unsubscribe();
  }
}
