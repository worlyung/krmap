# 자동화: 명령줄(krmap) · MCP 서버 · 에이전트

고정 색 구간·전후 비교·연도·설명 요소·보고서·xlsx·HTML의 추가 설정은 [비교·보고서 도구](advanced.md)를 참고하세요.

웹 도구와 **같은 그리기 코드**(`web/render.js` 등)를 Node 에서 돌려, 사람 손 없이 SVG · PNG · PPTX 지도를 만듭니다.
Claude Code · Codex 같은 코딩 에이전트는 MCP 서버를 쓰거나 명령줄을 직접 부르면 됩니다.

유용하게 쓰셨다면 **[GitHub Star로 응원해 주세요 ⭐](https://github.com/worlyung/krmap)**. 다음 개선을 이어가는 데 큰 힘이 됩니다.

## 준비

```bash
git clone <이 저장소> && cd <저장소>
npm install          # Node 20 이상
npm test             # 32개 확인 (인터넷 필요 없음)
```

PNG 의 한글은 `npm install` 로 함께 받는 프리텐다드(Pretendard, SIL OFL)로 그립니다. 다른 글꼴은 `--font 글꼴.ttf`.
SVG 는 프리텐다드가 있으면 그것을, 없으면 애플 SD 고딕 · 맑은 고딕 순으로 씁니다. PPTX 는 어느 PC 에나 있는 맑은 고딕으로 넣습니다.

## Claude Code 에 붙이기

저장소 루트의 `.mcp.json` 에 서버가 적혀 있어서, 이 폴더에서 `claude` 를 열면 `korea-map` 서버를 쓸지 묻습니다.
다른 폴더에서도 쓰려면:

```bash
claude mcp add korea-map --scope user -- node /절대/경로/tools/mcp-server.mjs
```

`.claude/skills/korea-map/SKILL.md` 는 Claude Code 가 지도 요청을 받을 때 읽는 사용법입니다.

## Codex 에 붙이기

`~/.codex/config.toml`:

```toml
[mcp_servers.korea-map]
command = "node"
args = ["/절대/경로/tools/mcp-server.mjs"]
```

또는 `codex mcp add korea-map -- node /절대/경로/tools/mcp-server.mjs`.
저장소 안에서 Codex 를 쓰면 `AGENTS.md` 의 안내를 따라 명령줄(`node tools/krmap.mjs`)도 바로 씁니다.

## MCP 도구

| 도구 | 하는 일 |
|---|---|
| `find_region` | 이름·코드로 지역 찾기 (애매한 이름은 후보 목록) |
| `list_neighbors` | 맞닿은 주변 지역 (단위, 몇 겹) |
| `list_indicators` | 내장 통계 지표 id · 이름 |
| `get_stats` | 지역들의 통계 값 (`within` 으로 한 지역 안 전부) |
| `locate_pins` | 주소·좌표가 어느 지역인지 |
| `render_map` | spec → SVG · PNG · PPTX 파일 + 요약 + 미리보기 그림 |
| `map_spec_reference` | 이 문서 |

`render_map` 의 파일은 `out_dir`(기본: 서버를 띄운 폴더의 `out/`)에 저장되고, 결과에 절대 경로가 옵니다.

## 통계 MCP 와 함께 쓰기 (KOSIS 등)

통계청 KOSIS 를 읽는 MCP 서버(예: [Korean Stats MCP · nagyeop/kosis_mcp](https://github.com/nagyeop/kosis_mcp), MIT)를 이 서버와 함께 붙이면,
에이전트가 숫자를 찾아 바로 지도로 만듭니다. 이 도구는 숫자를 가져오지 않고, 받은 표를 지도에 맞추는 일만 합니다.

1. 통계 MCP 로 지역별 값을 받습니다 — 예: "서울 자치구별 1인 가구 비율", "시도별 합계출산율".
2. 결과를 `render_map` 의 `data.rows` 로 넘기고, 출처(표 ID · 기준 시점)를 `source` 에 적습니다.
3. 결과의 `unmatched` 가 비었는지 확인합니다. 이름이 다르면(예: "전라남도" ↔ 2026 통합 이후 "전남광주통합특별시") `sido17: true` 로 나눠 보거나 이름을 고쳐 다시 부릅니다.

```json
{
  "regions": ["서울특별시"], "unit": "시군구",
  "data": {"rows": [{"지역": "종로구", "1인가구비율": 46.1}, {"지역": "중구", "1인가구비율": 45.0}], "by": "1인가구비율"},
  "title": "서울 자치구별 1인 가구 비율", "source": "통계청 KOSIS, 인구총조사(DT_xxxx, 2025)",
  "baseColor": "#7A5AF0", "look": "유리"
}
```

Claude Code 에 함께 붙이기 (통계 서버는 그 서버 안내대로 설치 · 키 발급):

```bash
claude mcp add korea-map --scope user -- node /절대/경로/tools/mcp-server.mjs
claude mcp add kosis --scope user -e KOSIS_API_KEY=발급받은키 -- /절대/경로/kosis-mcp/.venv/bin/kosis-mcp
```

Codex(`~/.codex/config.toml`):

```toml
[mcp_servers.korea-map]
command = "node"
args = ["/절대/경로/tools/mcp-server.mjs"]

[mcp_servers.kosis]
command = "/절대/경로/kosis-mcp/.venv/bin/kosis-mcp"
env = { KOSIS_API_KEY = "발급받은키" }
```

## 명령줄

```bash
node tools/krmap.mjs help
node tools/krmap.mjs find 중구                         # 같은 이름이 어디어디 있는지
node tools/krmap.mjs neighbors 대전광역시 --unit 시군구
node tools/krmap.mjs indicators
node tools/krmap.mjs stats 대전광역시 세종 --indicators pop,old60R
node tools/krmap.mjs stats --in 경기도 --unit 시군구 --json
node tools/krmap.mjs render --region 대전광역시 --stat old60R --stat-labels pop --title "대전 주변 고령 인구" --source
node tools/krmap.mjs render spec.json --format pptx --out out/보고서.pptx
```

`npm link` 를 하면 `krmap` 으로 바로 부를 수 있습니다. 모든 명령에 `--json` 을 붙이면 결과가 JSON 입니다.

## spec (지도 설정) 전체

JSON 하나로 지도 한 장을 정합니다. 칸은 전부 고를 수 있고, 비우면 기본값입니다.
웹 도구에서 **작업 저장**한 파일(`{"state": ..., "fileText": ...}`)을 그대로 spec 으로 넣어도 똑같이 나옵니다.

### 지도 방식 (셋 중 하나)

| 칸 | 값 | 뜻 |
|---|---|---|
| `region` | `"대전광역시"`, `"대전 유성구"`, `"30"` | 이 지역과 주변 지역 |
| `neighbors` | `0` · `1`(기본) · `2` | 주변 몇 겹 |
| `neighborUnit` | `"시도"` · `"시군구"`(기본) · `"일반구"` · `"읍면동"` | 주변을 나눌 단위 |
| `inner` | `"시군구"` · `"읍면동"` … | 고른 지역 안쪽을 나눠 그리기 |
| `context` | `false` | 오른쪽 위 전국 위치도 빼기 |
| `regions` | `["충청남도", "세종"]` | 여러 지역 직접 고르기 |
| `unit` | `"시군구"` … | `regions` 를 이 단위로 나눠 고르기 (충청남도 → 충남의 시군 15곳) |
| `fit` | `false` | 고른 곳에 맞춰 확대하지 않기 |
| `hideOthers` | `true` | 고르지 않은 지역은 그리지 않기 |
| `nationalUnit` | `"시도"`(기본) · `"시군구"` | 위 둘이 없을 때: 전국 지도 |

지역 이름은 `"유성구"`, `"대전 유성구"`, `"대전광역시 유성구"`, 행정기관코드(`"30200"`) 모두 됩니다.
`"중구"` 처럼 여러 곳에 있는 이름은 오류와 함께 후보가 나오니 시도를 붙이세요.

### 모양

| 칸 | 값 |
|---|---|
| `layout` | `"실제"`(기본) · `"벌려"`(지역끼리 띄움) · `"네모"` · `"육각"`(타일 지도) |
| `explode` | 벌려 놓는 정도 0~1 |
| `tileGap` | 타일 사이 틈 0~0.4 |
| `theme` | `"코발트"` · `"코랄"` · `"에메랄드"` · `"라벤더"` · `"먹"` · `"미드나잇"` |
| `baseColor` | `"#13A07F"` 처럼 색 하나 → 대상 · 주변 · 바탕 · 글자색과 데이터 색 단계까지 그 색에 맞춰 만듭니다 (OKLCH 로 밝기를 고르게). `darkBase: true` 면 어두운 바탕 |
| `look` | 디자인 방식: `"기본"` · `"유리"`(글라스모피즘) · `"입체"`(종이 오린 듯 두께) · `"소프트"`(뉴모피즘) · `"네온"`. 대상 색의 색상으로 바탕 그라데이션 · 빛을 만듭니다. 유리는 데이터가 있으면 밝은 유리로 바뀝니다 |
| `colors` | `{"target": "#...", "neighbor": "#...", ...}` 색 하나하나 바꾸기 |
| `distinct` | `true` 면 이웃끼리 다른 색 |
| `shadow` · `sidoLines` · `halo` · `subLabel` · `background` | 켜고 끄기 |
| `fontScale` · `lineScale` | 글자 · 선 크기 배율 |
| `aspect` | `"16:9"` · `"4:3"` · `"1:1"` · `"auto"` |
| `labels` | `"all"`(기본) · `"none"` · `"side"`(양옆 줄로 모두 빼기) · `["대전광역시", "세종"]`(이 지역만) |

### 지역 이름 자리 · 지시선

| 칸 | 값 | 뜻 |
|---|---|---|
| `labelPlace` | `"auto"`(기본) | 이름을 지역 안에 쓰고, 모양 안에 안 들어가는 이름만 밖으로 빼서 선으로 잇습니다. 셋 이하면 가까운 빈자리에, 넷 이상이면 지도 양옆에 줄을 세웁니다 |
| | `"side"` | 이름(과 값)을 모두 지도 양옆 줄에 씁니다. 줄 자리만큼 지도가 줄어듭니다 (인포그래픽식) |
| `leaders` | `false` | 안 들어가는 이름을 빼지 않고 생략 |

이름이 "들어간다"는 것은 이름 상자의 네 귀퉁이 가운데 셋 이상과 가운데가 실제 지역 모양 안에 있다는 뜻입니다.
타일 지도에서는 칸 안에 맞춰 쓰므로 지시선을 쓰지 않습니다.

### 제목 · 범례

| 칸 | 값 |
|---|---|
| `title` · `subtitle` | 지도 위 제목 · 부제 |
| `source` | `true` 면 아래에 출처 문구. 글로 주면 데이터 출처로 앞에 씁니다: `"통계청 KOSIS, 주민등록인구현황(DT_1B04005N, 2026.09.)"` → "출처: 통계청 KOSIS …, 경계: 통계청 SGIS(2026.10.01)" |
| `legend` | `"tl"` · `"tr"` · `"bl"` · `"br"` · `"none"` (색칠하면 기본 `br`) |
| `legendTitle` | 범례 제목 |

### 그룹 · 지역별 꾸미기

```json
"groups": [
  {"name": "1권역", "color": "#E8833A", "regions": ["대전광역시", "세종"]},
  {"name": "2권역", "regions": ["충청남도"], "unit": "시군구"}
],
"styles": {"대전 유성구": {"fill": "#FFD54F", "text": "#333333", "hideLabel": false}}
```

### 데이터로 색칠

**내장 통계** (행정안전부 주민등록 인구통계, 시도 · 시군구):

```json
{"region": "대전광역시", "stat": "old60R", "statLabels": ["pop", "old60R"]}
```

`stat` 은 지표 id 나 이름(`"60세 이상 비율"`). 목록은 `krmap indicators` / `list_indicators`.
주요 id: `pop` 총인구, `hh` 세대수, `young`/`youngR` 20~39세, `old60`/`old60R` 60세 이상, `old70R`, `kidR` 0~19세,
`agingI` 고령화지수, `yoy`/`yoyR` 1년 증감, `sexR` 성비, `a0`~`a10` 10세 단위.

**내 표** (CSV, 탭, 엑셀 붙여넣기 · 첫 열은 지역 이름이나 코드):

```json
"data": {"table": "지역\t찬성\t반대\n천안시\t52\t40", "poll": true}
"data": {"file": "여론조사.csv", "by": "찬성률"}
"data": {"file": "인구.csv", "ratio": ["청년", "총인구"], "labels": ["청년"]}
```

- `rows`: 통계 MCP 가 준 결과를 그대로 `[{"지역": "광진구", "청년비율": 31.2}, …]` 또는 `[["지역", "값"], ["광진구", 31.2]]`. 지역 열(지역 · region · name · 시군구 …)을 맨 앞으로 옮겨 표로 만듭니다
- `by`: 이 열의 값으로 단계 색 (숫자) 또는 분류 색 (글자)
- `ratio`: `[A, B]` → A ÷ B × 100
- `poll`: `true`(숫자 열 전부) 또는 `["후보1", "후보2"]` → 가장 높은 열의 색, 차이가 적을수록 옅게
- 표가 그리는 단위보다 잘게 나뉘어 있으면(예: 읍면동 표로 시군구 지도) 더해서 씁니다. 상위 지역 합계가 함께 있으면 그 안의 하위 지역 값은 중복으로 더하지 않습니다.
- 지역 이름 없이 `코드,값` 두 열만 넣어도 됩니다. 머리글이 `코드`인 열은 2·5·10자리 행정기관코드를 받습니다.
- 여러 장을 만들 때도 각 장의 `ambiguous`에 애매한 지역 이름을 돌려줍니다. `unmatched`와 함께 확인하고 시도 이름을 붙여 다시 만드세요.
- 행정안전부 연령별 인구 파일(1세 단위)도 그대로 넣으면 연령 열을 알아봅니다.
- `palette`: `blue` · `green` · `orange` · `red` · `purple` · `viridis` · `diverge`, 또는 지금 색 조합에서 만드는 `theme`(한 색 단계) · `themeDiverge`(대상 색 ↔ 짝 색). `baseColor` 를 주면 기본이 `theme`. 어두운 바탕이면 단계가 뒤집혀 큰 값이 밝게 나옵니다
- `steps`: 단계 수 (기본 5), `method`: `"quantile"` · `"equal"`
- `showValues: false`: 이름 아래 값 숨기기

**원 크기(버블)**: 인구 · 매출 · 지점 수처럼 "개수"인 값은 면 색보다 원 크기가 정직합니다 (면적이 넓은 군 지역이 커 보이지 않음).

```json
{"region": "대전광역시", "stat": "pop", "bubbles": true, "bubbleScale": 1.2}
```

- 원 넓이가 값에 비례합니다. 음수 · 0 은 원을 그리지 않습니다. 지역 바탕은 회색이 됩니다.
- 범례에는 겹친 원 세 개(1 · 2 · 5 로 끝나는 값)가 같은 눈금으로 들어갑니다.
- `bubbleScale`: 가장 큰 원 크기 배율 (기본 1). 타일 배치에서는 면 색으로 칠합니다.

**3D 높이**: 값이 클수록 높이 솟은 기둥으로 그립니다. 색 단계는 면 색과 같습니다.

```json
{"regions": ["충청남도"], "unit": "시군구", "stat": "pop", "height3d": true, "yaw": -20, "tilt": 45, "heightScale": 1}
```

- 높이는 0을 바닥으로 값에 비례합니다. 0 이하이거나 값이 없는 지역은 바닥에 둡니다.
- `heightStyle`: `"지역 기둥"`(기본) · `"막대"` · `"뾰족탑"` · `"떠 있는 판"` · `"같은 두께"`. 같은 두께는 값을 색으로만 보여 주어 음수나 비율에도 씁니다.
- `yaw`: 방향 -180~180 (기본 -20), `tilt`: 기울기 20~85 (기본 45, 클수록 위에서 내려다봄), `heightScale`: 높이 배율 0.2~2 (기본 1)
- 앞 기둥에 가리거나 서로 겹치는 이름은 빼고 그립니다. 타일 배치에서는 면 색으로 칠합니다.
- 디자인은 기본으로 그리고, 확대 상자 · 지시선 · 양옆 이름 줄 · 반경 원은 함께 쓰지 않습니다.

#### KOSIS 표 받기

`node --env-file=.env tools/kosis.mjs --table DT_1YL20931 --out out/문화시설.tsv` 로 시도 · 시군구 통계표 하나를 받아 `"data": {"file": "out/문화시설.tsv"}` 로 넘깁니다. 출처 문구는 받은 뒤 화면에 나옵니다. `.env` 에 `KOSIS_API_KEY` 가 있어야 합니다. 지역 말고 성별 · 연령 같은 분류가 더 있는 표는 받지 못합니다.

KOSIS 의 지역 번호는 행정구역 코드와 다릅니다(KOSIS 11110 은 노원구, 행정구역 11110 은 종로구). KOSIS 값을 직접 넘길 때는 번호 말고 "서울 노원구" 처럼 이름을 쓰세요.

### 지점 핀

```json
"pins": [
  {"name": "대전시청", "lat": 36.3504, "lng": 127.3845, "category": "관공서"},
  {"name": "세종청사", "address": "세종특별자치시 도움6로 11"}
],
"geocode": true,
"pinStyle": {"shape": "물방울", "color": "#E53935", "size": 1, "labels": true, "byCategory": true},
"colorByPins": false
```

- `pins` 는 목록, 붙여넣은 표(`이름⇥주소⇥분류` 또는 `이름⇥위도,경도`), 파일 경로 모두 됩니다.
- 주소는 인터넷(OpenStreetMap Nominatim, 1초에 한 건)으로 찾고, 안 되면 주소 속 동 · 시군구의 가운데에 꽂습니다. 결과 `pins[].quality` 로 어떻게 찾았는지 알 수 있습니다.
- `colorByPins: true` 면 지역별 지점 수로 색칠합니다.

### 기타

| 칸 | 뜻 |
|---|---|
| `insets` | 전국 시군구 · 읍면동 지도에서 오른쪽에 확대 상자: `true`(특별시·광역시 전부) 또는 `["서울", "부산", "대구", "인천", "광주", "대전", "울산"]` 가운데 고르기. 본 지도에는 그 범위를 가는 테두리로, 상자 안에는 구 이름 · 값을 씁니다. 인천 상자에는 옹진군을 넣지 않습니다 |
| `sido17` | 광주 · 전남을 나눠 17개 시도로 (기본은 2026.7. 통합된 전남광주통합특별시) |
| `splitGu` | 일반구가 있는 시(수원 · 성남 …)를 구로 나눠 고르기 |
| `formats` · `out` · `name` · `width` | 만들 파일, 저장 위치, 파일 이름, 그림 폭(px) |

### 분석 그래프

지도와 같은 표로 그래프 카드를 그려 지도 오른쪽에 붙입니다. 웹 도구의 "데이터 → 분석 그래프"와 같습니다. PPTX 에서는 그래프도 고칠 수 있는 도형으로 들어갑니다.

```json
{"regions": ["충청남도"], "unit": "시군구", "stat": "pop", "graphs": ["관계 보기", "늘고 준 곳", {"type": "구성 비교", "columns": ["0~19세 비율", "20~39세 비율", "40~59세 비율", "60세 이상 비율"]}]}
```

| 종류 | 보여 주는 것 | 고를 수 있는 칸 |
|---|---|---|
| `순위` | 지도에 칠한 값의 순위 | |
| `전국 속 위치` | 지도 속 지역과 같은 단위의 나머지 지역이 퍼진 모습 | |
| `관계 보기` | 두 값의 관계 | `x`, `y`, `size` (`"none"` 이면 같은 크기) |
| `늘고 준 곳` | 늘어난 곳과 줄어든 곳 | `value` |
| `구성 비교` | 고른 열의 합을 100%로 본 비중 | `columns` (2~6개) |
| `쏠림 보기` | 큰 곳부터 더한 비중. 개수인 열만 | `value` |
| `한눈 표` | 지역 × 열 색 표 | `columns` (10개까지) |
| `두 곳 비교` | 두 지역의 방사형 비교 | `a`, `b`, `columns` (3~8개) |
| `아이콘 순위` | 막대 대신 아이콘을 세워 비교. 아이콘 하나의 몫을 함께 적음 | `value`, `icon` |
| `100명으로 보기` | 한 지역의 구성을 아이콘 100개로 | `a`, `columns` (2~5개), `icon` |
| `숫자 카드` | 큰 아이콘과 숫자. 개수는 합계, 비율은 중앙값 | `columns` (6개까지) |

- `graphs: true` 는 모두 넣습니다. 아이콘은 열 이름에 든 낱말(공연 · 축제 · 경찰 · 버스 …)로 고르고, `icon` 에 이름을 적으면 그것을 씁니다. `chartHighlight` 로 강조할 지역을 정합니다.
- 칸을 비우면 내장 통계는 인구 · 연령 열을, 붙여넣은 표는 앞쪽 숫자 열을 씁니다.
- 지역이 많으면 15곳(한눈 표는 20곳)까지만 줄로 세우고 카드에 몇 곳인지 적습니다. 그릴 수 없는 자료면 카드에 이유를 적습니다.

### 지도 없이 표로 만드는 HTML 슬라이드

지역과 상관없는 통계(연도 · 달 · 분야별)도 같은 그래프로 발표 화면을 만듭니다. 웹 도구의 "통계" 탭과 같습니다.

표(CSV · 탭)를 주면 맞는 그래프를 알아서 고릅니다. 첫 칸은 이름, 다음 칸부터 숫자입니다: `krmap slides 표.csv --title "축제 3년" --out 이름.html`

장을 직접 정하려면 JSON 으로 적습니다: `krmap slides 자료.json --out 이름.html`

```json
{
  "title": "축제 3년", "name": "2023~2025년", "source": "출처: …", "color": "#1C2F86",
  "tables": {"해": {"it": "해", "columns": [{"name": "방문객", "unit": "명"}], "rows": [["2023년", 81000], ["2024년", 96000], ["2025년", 124000]]}},
  "cover": {"table": "해", "value": "방문객"},
  "slides": [{"table": "해", "type": "흐름 보기", "title": "연도별 방문객", "value": "방문객"}]
}
```

- 표의 `it` 은 줄 하나를 부르는 말(해 · 달 · 장르)이고, 달처럼 돌고 도는 줄은 `"cycle": true` 를 적으면 많은 달과 적은 달을 비교합니다. 비율 열은 `"kind": "pct"` 를 적습니다.
- `type` 은 위 표의 종류에서 `전국 속 위치` 를 뺀 것과 `흐름 보기` 입니다. `highlight` 로 강조할 줄을 정합니다.
- 공연통계(KOPIS)는 `node --env-file=.env tools/kopis.mjs --from 2020 --to 2025 --genre 국악 --out out/공연통계.json` 으로 받습니다. `.env` 에 `KOPIS_API_KEY` 가 있어야 하고, 열쇠는 결과 파일에 들어가지 않습니다.

### 지도 옆 차트 (ztd-charts)

숫자 값으로 칠한 지도(`stat` · `data.by` · `data.ratio`) 오른쪽에 같은 값으로 그린 차트 카드를 붙여 한 장으로 만듭니다. 차트는 [ztd-charts](https://github.com/Junhan2/ztd-charts)(MIT)로 그립니다. 선택 의존성이라 `npm install` 때 함께 설치되며, 없으면 `npm install ztd-charts react react-dom` 안내가 나옵니다.

```json
{"regions": ["충청남도"], "unit": "시군구", "stat": "old60R", "charts": ["rank", "distribution"]}
{"region": "대전광역시", "stat": "old60R", "charts": true}
{"nationalUnit": "시군구", "stat": "yoyR", "charts": [{"type": "rank", "top": 10}, "분포"], "chartHighlight": "화성시"}
```

| 칸 | 뜻 |
|---|---|
| `charts` | `true`(순위 · 분포 둘 다) 또는 목록 (세 개까지). 글자로 `"rank"`·`"순위"`, `"distribution"`·`"분포"` 또는 `{type, title, subtitle, takeaway, top, compare}` |
| `chartHighlight` | 차트에서 강조할 지역. 없으면 주변 지도의 대상 지역, 그다음 값이 가장 큰 곳 |

- **순위(rank)**: 지역별 가로 막대, 값 순. 20곳이 넘으면 상위 15곳(`top` 으로 바꿈)이고, 강조 지역은 순위 밖이어도 끝에 붙입니다. 아래 한 줄 결론은 "서천군 55.1%, 아산시의 2.4배"처럼 자동으로 씁니다.
- **분포(distribution)**: 지도 속 지역과 지도 밖 같은 단위 지역(전국)을 점으로 나란히 놓고 중앙값을 비교합니다. 전국 지도이거나 `compare: false` 면 지도 속 지역만.
- 색은 지도의 데이터 색 단계를 따릅니다 (강조는 가장 진한 단계, 나머지는 옅은 단계). 단위와 소수 자리도 지도 값과 같습니다.
- SVG · PNG 는 지도와 차트가 한 그림, PPTX 는 지도는 지금처럼 편집할 수 있는 도형이고 차트는 그림으로 들어갑니다. 슬라이드 묶음도 장마다 차트를 붙입니다.
- 결과 JSON 의 `charts: [{type, takeaway}]` 로 차트 결론을 볼 수 있습니다. 웹 도구에는 아직 없습니다.

### 여러 장 (슬라이드 묶음)

PPTX 하나에 슬라이드를 여러 장 넣습니다. 바깥 칸은 모든 장에 공통이고, 제목의 `{지역}` 은 장마다 지역 이름으로 바뀝니다 (없으면 이름을 앞에 붙임).

```json
{"each": "시도", "stat": "old60R", "title": "{지역} 주변 고령 인구"}
{"each": {"in": "충청남도", "unit": "시군구"}, "inner": "읍면동", "title": "{지역} 읍면동"}
{"each": {"regions": ["대전광역시", "세종", "청주시"]}, "stat": "pop", "bubbles": true}
{"slides": [{"region": "대전광역시"}, {"nationalUnit": "시군구", "insets": true}], "theme": "코랄"}
```

- `formats` 기본은 `["pptx"]`. `"png"` · `"svg"` 를 넣으면 장마다 `이름_01.png` … 도 만듭니다.
- 웹 도구의 "작업 저장" 파일에 슬라이드 묶음이 있으면 `krmap render 작업.json` 이 그 묶음을 PPTX 로 만듭니다.
- 결과는 `{files, slides, items: [{slide, title, colored, unmatched, warnings}]}`. MCP 미리보기는 첫 장입니다.
- 명령줄: `--each 시도` · `--each 충청남도 --each-unit 시군구`. 300장까지.

## 예

```json
{
  "region": "대전광역시",
  "neighbors": 1,
  "stat": "60세 이상 비율",
  "statLabels": ["pop"],
  "theme": "코랄",
  "title": "대전과 주변 시군의 고령 인구",
  "subtitle": "60세 이상 인구 비율",
  "source": true,
  "formats": ["pptx", "png"],
  "out": "out/대전_고령.pptx"
}
```

```json
{
  "regions": ["충청남도"], "unit": "시군구", "layout": "육각",
  "data": {"file": "충남_여론조사.csv", "poll": ["A후보", "B후보"]},
  "title": "충남 시군별 우세 후보", "legend": "tr"
}
```

```json
{
  "nationalUnit": "시군구", "labels": "none",
  "pins": "지점목록.csv", "colorByPins": true, "title": "전국 지점 분포"
}
```

## 결과 (`--json` / `render_map`)

```json
{
  "files": ["/.../out/대전_고령.pptx", "/.../out/대전_고령.png"],
  "title": "대전과 주변 시군의 고령 인구",
  "size": [1600, 1366],
  "colored": 9,
  "unmatched": [],
  "ambiguous": [],
  "legend": {"title": "60세 이상 비율", "items": ["…"]},
  "pins": [],
  "warnings": [],
  "charts": [{"type": "rank", "takeaway": "…"}],
  "source": "출처: 경계: 통계청 SGIS(2026.10.01), 인구: 행정안전부 주민등록 인구통계(2026.07)"
}
```

`unmatched`(표에서 지도에 못 맞춘 이름)와 `ambiguous`(여러 곳인 이름)가 비어 있는지 꼭 확인하세요.
