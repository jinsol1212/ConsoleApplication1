# lol-scrim-bot

롤 내전용 Discord 봇.

- **모집**: `/내전 모집` → 참가/나가기/밸런스/랜덤/마감 버튼
- **밸런스**: 저장된 내전 전적(승률·KDA) 점수로 팀 합 차이 최소 분할
- **연동**: `/연동` 라이엇ID → 디스코드 유저 매칭
- **결과**: `/경기저장 코드:KR_...` Riot matchId로 KDA·승패 저장
- **전적/랭킹**: `/전적`, `/랭킹`

## 준비

1. [Discord Developer Portal](https://discord.com/developers/applications)에서 앱 생성  
   - Bot → Reset Token → `DISCORD_TOKEN`  
   - OAuth2 → Client ID → `DISCORD_CLIENT_ID`  
   - Bot 초대 스코프: `bot` + `applications.commands`  
   - 권한: Send Messages, Embed Links, Use Slash Commands
2. [Riot Developer Portal](https://developer.riotgames.com/) Personal API Key → `RIOT_API_KEY`  
   (개발 키는 24시간 만료. 프로덕션은 앱 승인 필요)
3. 환경 변수:

```bash
cp .env.example .env
# .env 채우기
```

## 실행

```bash
cd lol-scrim-bot
npm install
npm run register   # 슬래시 커맨드 등록 (길드 ID 있으면 즉시)
npm start          # 또는 npm run dev
```

## 커맨드

| 커맨드 | 설명 |
|--------|------|
| `/내전 모집 [제목] [인원]` | 모집 임베드 + 버튼 |
| `/내전 현황 번호:` | 특정 내전 상태 |
| `/연동 라이엇id:` | `닉#태그` 저장 |
| `/경기저장 코드: [내전번호:]` | matchId 조회·저장 |
| `/전적 [유저]` | 개인 전적 |
| `/랭킹` | 서버 승수 랭킹 |

경기코드는 롤 클라이언트 전적/서드파티(op.gg 등)에서 `KR_숫자` 형태.  
커스텀 게임도 match-v5에 잡히면 동일하게 저장 가능.

데이터: 로컬 `data/scrim.db` (SQLite).

## 밸런스

- 점수 = 승률·KDA 기반 (전적 없으면 `1000`)
- **밸런스** 버튼: 팀 점수 합 차이 최소인 5v5(또는 N/2) 조합 선택
- **랜덤** 버튼: 완전 무작위
- 표본 적으면 기본값 쪽으로 당겨짐. 티어/솔랭 MMR은 아직 안 씀.

## 메모

- 개발용 Riot 키 rate limit 빡셈. 연달아 `/경기저장` 치면 429 날 수 있음.
- 연동 안 한 유저는 경기에 라이엇닉만 남고 전적/랭킹·밸런스에 안 잡힘(기본 1000).

