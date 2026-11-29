"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { io } from "socket.io-client";
import { API_URL, apiFetch } from "@/lib/api-client";
import type { Occupancy } from "@/types/occupancy";

/**
 * Trạng thái kết nối thời gian thực:
 * - `connecting`: chưa nối được lần nào (vd. máy chủ Render đang khởi động lại, mất 30–50 giây).
 * - `live`: đang nhận cập nhật tức thì.
 * - `reconnecting`: đã mất kết nối, đang tự nối lại; số đang hiện có thể đã cũ.
 * - `paused`: tab bị ẩn quá lâu nên tạm ngắt; mở lại tab là tự nối lại.
 */
export type LiveStatus = "connecting" | "live" | "reconnecting" | "paused";

export const OCCUPANCY_QUERY_KEY = ["occupancy"] as const;

/**
 * Tab bị ẩn quá thời gian này thì ngắt WebSocket. Kết nối mở làm API trên Render Free không ngủ
 * (tốn giờ chạy miễn phí); không ai nhìn thì không cần giữ.
 */
const PAUSE_AFTER_HIDDEN_MS = 60_000;

/** Máy chủ chủ động ngắt (vd. quá số kết nối tối đa): chờ rồi mới thử lại. */
const RETRY_AFTER_SERVER_DISCONNECT_MS = 30_000;

/** Chỉ nhận số mới hơn số đang có (tin đến muộn hoặc REST trả sau WebSocket). */
function pickNewer(current: Occupancy | undefined, incoming: Occupancy): Occupancy {
  if (current && Date.parse(incoming.observedAt) < Date.parse(current.observedAt)) return current;
  return incoming;
}

/**
 * Số chỗ trống công khai, cập nhật thời gian thực.
 * - Lần đầu: GET /occupancy (TanStack Query) để có số ngay cả khi WebSocket bị chặn.
 * - Sau đó: Socket.IO namespace /occupancy đẩy số mới mỗi khi có check-in/check-out. Mỗi lần nối
 *   (hoặc nối lại) máy chủ gửi luôn số hiện tại, nên không bị lệch sau khi rớt mạng.
 * - Không hỏi máy chủ định kỳ (không polling).
 */
export function useLiveOccupancy() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<LiveStatus>("connecting");

  const query = useQuery({
    queryKey: OCCUPANCY_QUERY_KEY,
    queryFn: async () => pickNewer(queryClient.getQueryData(OCCUPANCY_QUERY_KEY), await fetchOccupancy()),
    // WebSocket giữ số luôn mới; không tự tải lại theo thời gian.
    staleTime: Infinity,
  });

  useEffect(() => {
    // Chỉ dùng websocket (không long-polling), khớp cấu hình máy chủ.
    const socket = io(`${API_URL}/occupancy`, { transports: ["websocket"] });
    let pausedByVisibility = false;
    let pauseTimer: ReturnType<typeof setTimeout> | undefined;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let everConnected = false;

    socket.on("occupancy", (data: Occupancy) => {
      queryClient.setQueryData<Occupancy>(OCCUPANCY_QUERY_KEY, (current) => pickNewer(current, data));
    });
    socket.on("connect", () => {
      everConnected = true;
      setStatus("live");
    });
    socket.on("connect_error", () => {
      setStatus(everConnected ? "reconnecting" : "connecting");
    });
    socket.on("disconnect", (reason) => {
      if (pausedByVisibility) {
        setStatus("paused");
        return;
      }
      setStatus("reconnecting");
      // Máy chủ ngắt thì Socket.IO không tự nối lại; các lý do khác (rớt mạng, máy chủ khởi động lại) thì có.
      if (reason === "io server disconnect") {
        retryTimer = setTimeout(() => socket.connect(), RETRY_AFTER_SERVER_DISCONNECT_MS);
      }
    });

    const onVisibilityChange = () => {
      if (document.hidden) {
        pauseTimer = setTimeout(() => {
          pausedByVisibility = true;
          socket.disconnect();
        }, PAUSE_AFTER_HIDDEN_MS);
        return;
      }
      clearTimeout(pauseTimer);
      if (pausedByVisibility) {
        pausedByVisibility = false;
        setStatus("reconnecting");
        socket.connect();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      clearTimeout(pauseTimer);
      clearTimeout(retryTimer);
      socket.disconnect();
    };
  }, [queryClient]);

  return { ...query, status };
}

function fetchOccupancy(): Promise<Occupancy> {
  return apiFetch<Occupancy>("/occupancy", { auth: false });
}
