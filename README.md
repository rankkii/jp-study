# 나랑 일본어랑

**개발 진행 중 (In Development)** · `8.2.0+Nemo.UX5.1`

[웹에서 공부하기](https://preview-nemo-ux51.narang-jp-study.pages.dev/jp-study/) · [이전 버전과 기록 이전 안내](https://rankkii.github.io/jp-study/) · [변경 이력](CHANGELOG.md)

일본어를 공부하다 보면 단어를 외운 뒤 발음을 확인하고, 틀린 문제를 따로 모아 다시 풀고 싶을 때가 많았습니다. 이 과정을 한곳에서 이어가려고 만든 개인 웹 프로젝트입니다. 지금도 직접 공부하면서 어색한 발음과 번역, 휴대폰에서 불편한 부분을 고치고 있습니다.

## 학습 화면

![초기 상태의 PC 홈 화면과 다섯 학습 영역](docs/images/home.png)

<table><tr><td><img src="docs/images/word.png" width="290" alt="모바일 너비에서 본 학교 단어 카드와 발음 듣기"></td><td>

단어를 선택하면 읽기와 뜻을 보고 발음을 들을 수 있습니다. 헷갈리는 단어는 즐겨찾기나 개인 단어장에 넣습니다.

깜빡이 학습에서는 정답을 보여 주는 간격과 음성 반복 횟수를 정합니다. 맞춤 테스트를 풀고 나면 오답노트와 오늘의 복습에서 다시 확인할 수 있습니다.

화면은 학습 기록이 없는 Chrome에서 UX5.1 미리보기를 열어 캡처했습니다. 모바일 화면은 너비 390px로 확인했습니다.

</td></tr></table>

## 현재 구현한 기능

| 독립 학습 영역 | 자료 수 | 학습 내용 |
| --- | ---: | --- |
| 한자 | 2,139 | 뜻, 음독과 훈독, 획순, 쓰기 |
| 단어 | 3,651 | 읽기, 뜻, 예문 |
| 문법 | 715 | 접속과 쓰임, 예문 |
| 동사 활용 | 1,000 | 기본형과 활용형 |
| 형용사 활용 | 500 | い형용사, な형용사 |
| **합계** | **8,005** | |

원본 ID 21,303개 중 직접 학습할 수 있는 항목만 집계했습니다. 예문, 이전 기록을 열 때 필요한 항목 등도 원본에 남아 있습니다. 한자와 같은 표기의 단어라도 독립적으로 자주 쓰이면 유지했습니다.

- 한자는 학년별로, 단어 등은 JLPT 참고 급수별로 범위를 선택합니다. 급수는 비공식이며 추정값도 있습니다.
- 학습 목표와 달력, 개인 단어장·폴더, 검색, 오답 복습, 기록 내보내기와 병합을 지원합니다.
- 반응형 화면과 다크 모드를 제공합니다. 음성은 VOICEVOX Nemo 여성 1번 亜咲比 凛입니다.
- 처음 방문할 때는 인터넷이 필요합니다. 이후에는 저장된 화면, 학습 자료와 이미 받은 음원을 오프라인에서 사용할 수 있습니다. 브라우저가 저장 공간을 정리하면 일부 파일을 다시 받아야 합니다.

## 서비스 구조

```mermaid
flowchart TD
  Repo[GitHub 저장소] -->|main 루트| Pages[GitHub Pages 안내 및 구버전]
  Device[PC 또는 스마트폰] --> Browser[웹브라우저]
  Browser --> Pages
  Pages -->|사용자가 링크 선택| CF[Cloudflare Pages UX5.1 미리보기]
  Browser -->|직접 HTTPS 접속| CF
  CF --> Static[HTML · CSS · JS · 학습 JSON]
  CF --> Audio[음원 인덱스 · Pack96 묶음]
  Static --> SW[서비스 워커]
  SW --> Cache[브라우저 Cache Storage]
  Audio -->|재생 시 앱에서 해시 확인| Cache
  Browser <--> Local[사이트별 학습 기록]
  Local <--> File[사용자가 내보낸 백업 파일]
```

HTML, CSS, JavaScript로 화면과 학습 기능을 구현했습니다. 브라우저의 Service Worker와 Cache Storage로 화면과 자료를 보관합니다. 음성은 재생할 때 작은 인덱스와 최대 96KiB 묶음을 요청합니다. JavaScript가 SHA-256을 확인하고 필요한 MP3 구간만 잘라 재생합니다. [재생 코드](src/ux51/client.js#L897-L940)에서 확인할 수 있습니다.

GitHub Pages는 접속 안내와 이전 버전 이용을 담당합니다. 최신 미리보기는 별도로 배포한 Cloudflare Pages에서 화면과 음원을 같은 출처로 제공합니다. 이 저장소에 커밋해도 Cloudflare에 자동 배포되지 않습니다.

**기록을 옮길 때**는 이전 사이트의 설정에서 학습 기록을 내보낸 뒤 새 사이트에서 파일을 불러와 합쳐 주세요. 두 주소는 저장 공간이 다릅니다. 기록을 확인할 때까지 원본 파일을 보관하세요.

## 저장소 구조와 로컬 실행

| 경로 | 내용 |
| --- | --- |
| [src/ux51](src/ux51) | 미리보기와 동일한 클라이언트, 워커, HTML 원본, 음원 조회표, 학습 JSON |
| [assets](assets), [ui](ui) | 두 버전이 공유하는 글꼴, 획순, 스타일과 표시 코드 |
| [tools/serve.cjs](tools/serve.cjs) | 해시와 ID를 확인하고 UX5.1 파일을 로컬에 제공하는 Node.js 스크립트 |
| [index.html](index.html), [legacy.html](legacy.html) | GitHub Pages 안내와 이전 버전 진입점 |
| 루트의 client.js, worker.js, open/ | 기존 GitHub Pages 사용자를 위한 이전 버전 및 호환 처리 |

Node.js 22 이상에서 다음 명령을 실행합니다. 별도 패키지 설치는 필요 없습니다.

```sh
git clone https://github.com/rankkii/jp-study.git
cd jp-study
node tools/serve.cjs --check
node tools/serve.cjs
```

[로컬 학습 화면](http://127.0.0.1:5311/jp-study/)을 엽니다. 서버가 `index.html.source`를 시작 화면으로 제공하고 공통 파일을 연결합니다. 원본을 수정하면 서명된 파일 목록과 해시가 달라져 검사가 실패할 수 있습니다. 서명용 개인키는 제공하지 않습니다.

**저장소에는 Pack96 음원 묶음이 없습니다.** 로컬에서는 학습 화면과 데이터를 확인할 수 있습니다. 음성 재생과 듣기 문제는 상단의 웹 학습 링크에서 확인하세요.

## 개발 과정과 다음 작업

초기에는 한자와 단어를 읽고 쓰는 화면을 만들었습니다. 이후 학습 기록과 맞춤 시험을 추가했고, 웹에서 음원 파일을 하나씩 설치할 필요가 없도록 전송 구조를 바꿨습니다. UX5.1에서는 독립 학습 메뉴를 다섯 개로 줄였습니다. [주요 변경과 근거](CHANGELOG.md)를 따로 정리했습니다.

기획, 요구사항, 화면 방향과 음성 선택은 직접 결정했습니다. 실제 공부 중 발견한 문제를 바탕으로 개선하고 결과를 검토합니다. 구현, 데이터 처리, 테스트, 디버깅과 문서 작성에는 Codex 등 AI 개발 도구를 활용했습니다.

- **개선 중** — 학습용 음성의 발음·자연스러움, 번역·독음 검수, JLPT 분류, 모바일 사용성, 로딩과 캐시 안정성
- **한계** — 계정 동기화가 없어 다른 기기에서는 백업 파일을 옮겨야 합니다. 일부 예문과 뜻풀이에 AI 작성 자료가 있으며 오류가 남아 있을 수 있습니다.
- **예정·검토 중** — 청취 평가 후 최종 음성 결정, 자료 검수와 모바일 환경 개선, 기기 간 동기화 검토, 향후 iOS 앱 출시 준비. 현재는 웹 버전입니다.

## 자료와 음성 이용 조건

- 사전·급수 파생 자료는 [JMdict·KANJIDIC © EDRDG](https://www.edrdg.org/edrdg/licence.html), [OpenJLPT](https://github.com/evanclan/OpenJLPT) 등을 바탕으로 읽기와 표제를 선별하고 한국어 풀이와 분류를 가공했습니다. [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)과 [원저작자·변경 사항·개별 고지](src/ux51/dictionary-mit.txt)를 확인해 주세요.
- [FrequencyWords](https://github.com/hermitdave/FrequencyWords)는 검토 대상 선별에 참고했습니다. [Open Anki JLPT Decks](https://github.com/jamsinclair/open-anki-jlpt-decks)도 참고했고 원본 빈도표는 포함하지 않습니다.
- 획순은 [KanjiVG © Ulrich Apel](https://kanjivg.tagaini.net/)의 경로를 학습용으로 가공했습니다. [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)이 적용됩니다. 글꼴 고지는 [Noto](assets/noto.txt), [Pretendard](assets/pretendard.txt)에 있습니다.
- 현재 미리보기 음성은 [VOICEVOX Nemo](https://voicevox.hiroshiba.jp/nemo/term/) · 女声1 亜咲比 凛입니다. 엔진과 모델, 전체 음원은 저장소에 포함하지 않습니다. 구버전의 기존 공개 예시 파일에는 구버전 고지가 적용됩니다.
- 각 자료의 라이선스는 해당 자료에 적용됩니다. 저장소 전체에 같은 조건이 적용된다고 간주하지 마세요.
