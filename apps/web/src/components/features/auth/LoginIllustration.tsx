/**
 * Hình minh họa trang trí cho khung giới thiệu ở trang đăng nhập (nền ink): đèn thả trần và kệ sách,
 * gợi không khí phòng tự học. Chỉ để trang trí nên ẩn với trình đọc màn hình. Chỉ dùng màu trong bộ chuẩn.
 */

/** Ba đèn thả trần: vị trí ngang, chiều dài dây (đơn vị viewBox). */
const LAMPS = [
  { x: 40, cord: 46 },
  { x: 110, cord: 86 },
  { x: 180, cord: 58 },
];

/** Đèn thả trần kèm vùng sáng cam tỏa xuống. Đặt ở góc trên bên phải khung. */
export function PendantLamps({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 220 280" fill="none" className={className}>
      <defs>
        <linearGradient id="login-lamp-light" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: "var(--accent-orange)", stopOpacity: 0.3 }} />
          <stop offset="1" style={{ stopColor: "var(--accent-orange)", stopOpacity: 0 }} />
        </linearGradient>
      </defs>
      {LAMPS.map(({ x, cord }) => {
        const shadeBottom = cord + 22;
        return (
          <g key={x}>
            {/* Vùng sáng hình nón dưới chao đèn. */}
            <path
              d={`M${x - 14} ${shadeBottom} L${x + 14} ${shadeBottom} L${x + 46} ${shadeBottom + 150} L${x - 46} ${shadeBottom + 150} Z`}
              fill="url(#login-lamp-light)"
            />
            <line x1={x} y1="0" x2={x} y2={cord} className="stroke-white/30" strokeWidth="1.5" />
            {/* Chao đèn hình thang + bóng đèn. */}
            <path
              d={`M${x - 6} ${cord} L${x + 6} ${cord} L${x + 16} ${shadeBottom} L${x - 16} ${shadeBottom} Z`}
              className="fill-concrete"
            />
            <ellipse cx={x} cy={shadeBottom + 1} rx="6" ry="3" className="fill-signal" />
          </g>
        );
      })}
    </svg>
  );
}

/** Màu gáy sách, lặp theo vòng. */
const SPINE_COLORS = ["bg-signal", "bg-concrete", "bg-occupied", "bg-white", "bg-hairline", "bg-signal/70", "bg-white/60"];
/** Chiều rộng / chiều cao gáy sách (px), lặp theo vòng để kệ trông tự nhiên mà vẫn cố định giữa các lần render. */
const SPINE_WIDTHS = [14, 10, 18, 12, 16, 9, 20, 13, 11, 15];
const SPINE_HEIGHTS = [34, 40, 28, 44, 36, 30, 42, 38, 26, 40, 33];
const SPINE_COUNT = 48;

/** Kệ sách chạy ngang đáy khung; tràn bề ngang thì bị cắt bớt. */
export function BookShelf({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={className}>
      <div className="flex h-12 items-end gap-[3px] overflow-hidden px-6 sm:px-10 lg:px-14">
        {Array.from({ length: SPINE_COUNT }, (_, i) => {
          const tilted = i % 13 === 7; // thỉnh thoảng một cuốn nghiêng
          return (
            <span
              key={i}
              className={`relative shrink-0 rounded-[2px] ${SPINE_COLORS[i % SPINE_COLORS.length]} ${tilted ? "origin-bottom-left rotate-[8deg]" : ""}`}
              style={{ width: SPINE_WIDTHS[i % SPINE_WIDTHS.length], height: SPINE_HEIGHTS[i % SPINE_HEIGHTS.length] }}
            >
              {i % 3 === 0 && <span className="absolute inset-x-0 top-2 h-[3px] bg-ink/25" />}
            </span>
          );
        })}
      </div>
      {/* Mặt kệ. */}
      <div className="h-2 bg-white/15" />
    </div>
  );
}
