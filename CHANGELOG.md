# 주요 변경 이력

## UX5.1 · 8.2.0+Nemo.UX5.1

로컬 개발과 Cloudflare 미리보기에서 확인한 변경입니다. 아래 단계마다 GitHub에 별도 릴리스를 만들지는 않았습니다.

- 독립 학습 영역을 한자·단어·문법·동사 활용·형용사 활용으로 정리했습니다. 한자와 표기가 같은 단어 397개 중 318개는 유지하고 48개는 새로 제외했습니다. 31개는 이전부터 보존 항목이었습니다. 원본 ID와 이전 기록을 열 수 있도록 참조는 유지했습니다.
- 회화, 조사, 문장을 독립 메뉴와 신규 출제 영역에서 제외하고 필요한 예문은 연결했습니다.
- GitHub Pages의 이전 버전에서 기록을 내보낼 수 있도록 주소를 남겼습니다. 최신 학습은 Cloudflare 미리보기로 연결합니다.

## GitHub 이전 공개판 이후의 개발 과정

- 학습 문장과 활용형을 확장하고 읽기와 번역을 수정했습니다. 휴대폰 레이아웃을 조정하고 급수별 선택과 이어보기를 추가했습니다.
- 직접 합성한 MP3를 Pack96으로 묶고 요청 시 인덱스를 조회하도록 바꿨습니다. 내려받은 묶음은 해시 검증 후 캐시합니다. 현재 학습판에는 VOICEVOX Nemo 亜咲比 凛 한 목소리를 사용합니다.
- 깜빡이 자동 학습, 개인 단어장과 폴더, 학습 달력, 시험 결과 기반 복습을 추가했습니다. 백업 범위를 학습 기록에서 신규 설정과 단어장까지 넓혔습니다.
- Cloudflare Pages에서 index.html이 리디렉션되는 경우를 고려해 서비스 워커가 시작 화면을 디렉터리 주소로 요청하도록 변경했습니다.

## 이전 공개판 기록

| 커밋 | 변경 |
| --- | --- |
| [be7d06b](https://github.com/rankkii/jp-study/commit/be7d06b) | 1.4.0.4 · JLPT 학습 허브와 일일 목표 |
| [b1f5336](https://github.com/rankkii/jp-study/commit/b1f5336) | 1.4.0.3 · 급수 학습과 문장 학습 복구 |
| [dd9d81b](https://github.com/rankkii/jp-study/commit/dd9d81b) | 1.4.0 · 공개 학습과 오프라인 이용 |
| [fef49f0](https://github.com/rankkii/jp-study/commit/fef49f0) | 1.3.1 · 후리가나 정렬과 활용형·시험 화면 |
| [4ed3afd](https://github.com/rankkii/jp-study/commit/4ed3afd) | 1.3.0 · 오프라인 글꼴과 획순·쓰기 |
| [2e25aeb](https://github.com/rankkii/jp-study/commit/2e25aeb) | 1.2.0 · 반응형 학습 화면과 일일 연습 |
| [bdb4fcf](https://github.com/rankkii/jp-study/commit/bdb4fcf) | 초기 로컬 자료 읽기와 오프라인 화면 |
