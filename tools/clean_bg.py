# 회색(질감) 배경이 깔린 색칠 도안을 흰 배경으로 바꿉니다.
# 사용: python3 tools/clean_bg.py <입력 이미지> <출력 jpg>
# 원리: 그림 가장자리에서 시작해 "회색"(검은 선도 흰 바탕도 아닌 밝기) 픽셀만 따라가며 흰색으로 칠합니다.
#       캐릭터는 검은 외곽선(+흰 광택 테두리)으로 막혀 있어서 안쪽은 건드리지 않습니다.
#       캐릭터에 둘러싸인 배경 구멍(팔과 몸 사이 등)도, 덩어리 모양이면 같이 지웁니다.
#       (가는 선 모양은 그림의 선일 수 있어서 그대로 둡니다)
import sys
from collections import deque
from PIL import Image
import numpy as np

LO, HI = 85, 222          # 이 밝기 범위가 "배경 회색"(선: 85 미만, 흰 바탕: 222 초과)
HOLE_MIN, HOLE_FILL = 1500, 0.3   # 둘러싸인 구멍: 최소 픽셀 수, 상자 대비 채움 비율(덩어리 판정)
SPECK_MAX = 80                    # 배경에 떠 있는 이 크기 이하의 어두운 점은 얼룩으로 보고 지움

def clean(src, dst):
    im = Image.open(src).convert('RGB')
    a = np.asarray(im).astype(np.int32)   # int16이면 255*587이 넘쳐서 밝기가 엉망이 됨
    lum = (a[...,0]*299 + a[...,1]*587 + a[...,2]*114) // 1000
    h, w = lum.shape
    passable = (lum >= LO) & (lum <= HI)
    label = np.zeros((h, w), np.int32)   # 0 = 아직, -1 = 통과 불가
    label[~passable] = -1
    flat_p = passable.ravel(); flat_l = label.ravel()
    bg = np.zeros(h*w, bool)
    comp = 0
    def bfs(start):
        q = deque([start]); flat_l[start] = comp; pix = [start]
        while q:
            i = q.popleft(); y, x = divmod(i, w)
            for j in ((i-1) if x > 0 else -1, (i+1) if x < w-1 else -1, (i-w) if y > 0 else -1, (i+w) if y < h-1 else -1):
                if j >= 0 and flat_l[j] == 0:
                    flat_l[j] = comp; q.append(j); pix.append(j)
        return pix
    # 1) 가장자리와 이어진 회색 = 배경
    border = list(range(w)) + list(range((h-1)*w, h*w)) + list(range(0, h*w, w)) + list(range(w-1, h*w, w))
    for s in border:
        if flat_p[s] and flat_l[s] == 0:
            comp += 1; bg[bfs(s)] = True
    # 2) 캐릭터에 둘러싸인 큰 덩어리 모양 회색 = 배경 구멍
    holes = 0
    for s in np.flatnonzero(flat_p & (flat_l == 0)):
        if flat_l[s] != 0: continue
        comp += 1; pix = bfs(int(s))
        if len(pix) >= HOLE_MIN:
            ys, xs = np.divmod(np.array(pix), w)
            if len(pix) / ((np.ptp(ys)+1) * (np.ptp(xs)+1)) >= HOLE_FILL:   # numpy 2에는 ndarray.ptp()가 없음
                bg[pix] = True; holes += 1
    # 3) 배경 위에 떠 있는 작은 어두운 점(질감 얼룩)도 지움: 둘레가 거의 다 배경인 작은 덩어리만
    dark = (~passable).ravel() & (lum.ravel() < LO)
    seen = np.zeros(h*w, bool); specks = 0
    for s0 in np.flatnonzero(dark):
        if seen[s0]: continue
        q = deque([int(s0)]); seen[s0] = True; pix = [int(s0)]; ring = set()
        while q and len(pix) <= SPECK_MAX:
            i = q.popleft(); y, x = divmod(i, w)
            for j in ((i-1) if x > 0 else -1, (i+1) if x < w-1 else -1, (i-w) if y > 0 else -1, (i+w) if y < h-1 else -1):
                if j < 0: continue
                if dark[j] and not seen[j]: seen[j] = True; q.append(j); pix.append(j)
                elif not dark[j]: ring.add(j)
        if len(pix) <= SPECK_MAX and ring and sum(bg[j] for j in ring) / len(ring) >= 0.8:
            bg[pix] = True; specks += 1
        else:
            while q:   # 큰 덩어리(선)는 나머지도 '본 것'으로만 표시
                i = q.popleft(); y, x = divmod(i, w)
                for j in ((i-1) if x > 0 else -1, (i+1) if x < w-1 else -1, (i-w) if y > 0 else -1, (i+w) if y < h-1 else -1):
                    if j >= 0 and dark[j] and not seen[j]: seen[j] = True; q.append(j)
    out = np.asarray(im).copy().reshape(-1, 3)
    out[bg] = 255
    out = out.reshape(h, w, 3)
    # 4) 그림 둘레의 빈 여백을 잘라냄(가로로 긴 원본도 선택 화면 썸네일이 작아지지 않게), 둘레에 6% 여백만 남김
    ink = np.argwhere(out.min(axis=2) < 200)
    if len(ink):
        (y0, x0), (y1, x1) = ink.min(0), ink.max(0)
        m = int(max(y1 - y0, x1 - x0) * 0.06)
        y0, x0 = max(0, y0 - m), max(0, x0 - m); y1, x1 = min(h - 1, y1 + m), min(w - 1, x1 + m)
        out = out[y0:y1 + 1, x0:x1 + 1]
    Image.fromarray(out).save(dst, quality=92)
    print(f'{dst}: 배경 {bg.mean()*100:.1f}% 흰색으로, 둘러싸인 구멍 {holes}개, 얼룩 {specks}개 지움')

if __name__ == '__main__':
    clean(sys.argv[1], sys.argv[2])
