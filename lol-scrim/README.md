# lol-scrim

롤 내전 **밸런스 · 전적 저장** 로컬 프로그램.

- 플레이어 등록 (닉 + 라이엇ID)
- 선택 인원 **밸런스** / 랜덤
- 경기코드(`KR_…`) Riot 조회로 결과 저장 → 전적·랭킹·밸런스 점수 반영

## 실행

```bash
cd lol-scrim
cp .env.example .env   # RIOT_API_KEY
npm install
npm start
```

http://127.0.0.1:3847

## 흐름

1. 플레이어 추가 (전적 연동하려면 라이엇ID `닉#태그`)
2. 오늘 뛸 사람 체크 → **밸런스**
3. 게임 후 경기코드 저장

점수: 저장된 승률·KDA (전적 없으면 `1000`). 데이터: `data/scrim.db`.
