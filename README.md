# 해냄 · 사회를 읽다

중·고등학교 사회 교사를 위한 교과 연계 독서활동 자료실입니다. 통합사회1·2(고1)와 중학 사회①·②(중1)의 전 단원을 대단원 > 중단원(성취기준) 순서로 정리했습니다. 도서 219항목(실제 165종)이며, 여러 중단원에 연결된 책은 단원마다 다시 실려 383건으로 표시됩니다. 화면은 학교급(중학교·고등학교)을 먼저 고른 뒤 과목별 보기(과목 > 단원 > 책)와 도서별 보기(책 카드 + 연계 과목·단원)를 오갑니다. 처음 열면 고등학교 · 과목별 보기입니다. 주소로 바로 열려면 `?s=tongsa1|tongsa2|soc1|soc2`(과목별), `?school=high|mid&view=books`(도서별)을 붙입니다.

## 로컬에서 열기

폴더 구조를 유지한 채 `index.html`을 더블클릭하면 됩니다. 별도 설치나 서버 없이 최신 Edge, Chrome, Safari, Firefox에서 열 수 있습니다. 표지는 교보문고에서 불러오며, 연결에 실패하면 제목이 적힌 대체 표지가 나타납니다.

## 파일 구성

| 위치 | 내용 |
| --- | --- |
| `index.html` | 자료실 첫 화면 |
| `assets/style.css`, `assets/app.js` | 반응형 화면, 검색·수준 필터, 도서 상세 펼침, 활동지와 도서관 구매 신청 정보 |
| `data/books.json`, `data/books.js` | 도서·단원·성취기준·구입 추천 사유 원본과 브라우저용 데이터 |
| `worksheets/` | 교과연계 독서 활동지(책별 PDF), 학기용 독서 활동지(B유형 PDF·HWPX) |
| `designs/` | 디자인 시안과 이전 화면 백업(`backup-before-apply/`) |

## 데이터 갱신

1. `books.json`의 `books`에 도서 정보를 입력하고, `subjects[].units[].subs[].books`에 도서 ID를 원하는 순서로 넣습니다. 한 책을 여러 중단원에 연결하면 "…에도 수록" 배지가 자동으로 표시됩니다. 과목별 진로/진학 연계 제목과 구매 추천 사유 제목은 `subjects[]`의 `careerLabel`·`purchaseHeading`으로 바꿉니다.
2. `primary`와 `codes`는 `standards`의 코드를 사용합니다. 단원 머리에 표시할 문장은 해당 중단원의 `standard`에도 반영합니다. 가격을 갱신하면 `meta.checked`와 `meta.priceNote`를 함께 수정합니다.
3. 활동지 PDF를 추가할 때는 파일 이름을 `교과연계 독서 활동지_책이름.pdf`로 하고, `worksheet.view`와 `worksheet.download`에 사이트 루트 기준 상대 경로를, `label`에 `교과연계 독서 활동지_책이름`을 입력합니다. 준비 중인 책은 `worksheet` 값을 `null`로 둡니다. 도서관 구입 추천 사유는 `purchase.high`(고등학교용)와 `purchase.short`(간단 신청란용)에 씁니다.
4. 같은 내용을 `books.js`에 `window.SOC_DATA = { … };` 형식으로 저장합니다. 페이지는 이 파일을 읽습니다. Node.js가 있다면 프로젝트 폴더에서 다음 명령으로 두 파일을 동기화할 수 있습니다.

```sh
node -e "const fs=require('node:fs'); const data=JSON.parse(fs.readFileSync('data/books.json','utf8')); fs.writeFileSync('data/books.js','window.SOC_DATA = '+JSON.stringify(data,null,1)+';\n')"
```

## GitHub Pages에서 열기

1. 저장소 루트에 `index.html`, `assets/`, `data/`, `worksheets/`를 같은 구조로 올립니다.
2. 저장소의 **Settings → Pages → Build and deployment**에서 **Deploy from a branch**를 선택합니다.
3. 업로드한 브랜치(예: `main`)와 **/(root)**를 선택하고 **Save**를 누릅니다. 배포가 끝나면 Pages에 표시된 주소에서 자료실을 엽니다. [GitHub Pages 공식 안내](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
