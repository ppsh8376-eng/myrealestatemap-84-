// Master furniture & appliance inventory extracted from 가구 배치.pptx (10:1 scale -> real cm)
// Categories match the user's PPT color coding:
// - 'owned'   : 기소유 가구/가전 (#D97706 / orange)
// - 'storage' : 수납 기능 있음   (#0284C7 / sky blue)
// - 'buy'     : 추가 조달 필요   (#16A34A / green)
// - 'discard' : 버려도 될 것     (#9333EA / purple)

window.CATEGORIES = {
  owned:     { label: '기소유 가구/가전', color: '#E07A5F', bg: '#FDF2EE', border: '#B85A41', text: '#FFFFFF' },
  storage:   { label: '수납 기능 있음',   color: '#3D85A8', bg: '#EEF6FA', border: '#2A6482', text: '#FFFFFF' },
  item:      { label: '물건 (크기조절)',  color: '#64748B', bg: '#F1F5F9', border: '#475569', text: '#FFFFFF' },
  structure: { label: '구조물 (외벽/문)', color: '#1E293B', bg: '#E2E8F0', border: '#0F172A', text: '#FFFFFF' },
  space:     { label: '공간 영역 (빈공간)', color: '#0D9488', bg: '#F0FDFA', border: '#0F766E', text: '#0F766E' },
  buy:       { label: '추가 조달 필요',   color: '#489B75', bg: '#EEF8F3', border: '#317556', text: '#FFFFFF' },
  discard:   { label: '버려도 될 것',     color: '#8B6FA8', bg: '#F5F2F9', border: '#6A4F85', text: '#FFFFFF' },
};

window.DEFAULT_SPACES = [
  { id: 'sp-kids',     name: '아이 방',       w: 290, d: 280, h: 0, owner: '공용', category: 'space', shape: 'rect', group: '공간', note: '향후 아이 방 예약 공간 (3D 빈 영역)' },
  { id: 'sp-dress',    name: '드레스룸',      w: 240, d: 200, h: 0, owner: '공용', category: 'space', shape: 'rect', group: '공간', note: '드레스룸 용도 공간 (3D 빈 영역)' },
  { id: 'sp-study',    name: '서재 / 작업실', w: 260, d: 240, h: 0, owner: '공용', category: 'space', shape: 'rect', group: '공간', note: '서재 용도 공간 (3D 빈 영역)' },
  { id: 'sp-free',     name: '여유 공간',     w: 200, d: 180, h: 0, owner: '공용', category: 'space', shape: 'rect', group: '공간', note: '비워둘 여유 공간 (3D 빈 영역)' },
];

window.UTILITY_PRESETS = [
  // 콘센트 (벽면 1~6구)
  { type: 'outlet-1',   symbol: '🔲', label: '콘센트 (1구)',     w: 38, d: 20, color: '#EA580C', text: '#FFFFFF' },
  { type: 'outlet-2',   symbol: '🔲', label: '콘센트 (2구)',     w: 44, d: 20, color: '#EA580C', text: '#FFFFFF' },
  { type: 'outlet-3',   symbol: '🔲', label: '콘센트 (3구)',     w: 47, d: 20, color: '#EA580C', text: '#FFFFFF' },
  { type: 'outlet-4',   symbol: '🔲', label: '콘센트 (4구)',     w: 50, d: 20, color: '#EA580C', text: '#FFFFFF' },
  { type: 'outlet-5',   symbol: '🔲', label: '콘센트 (5구)',     w: 52, d: 20, color: '#EA580C', text: '#FFFFFF' },
  { type: 'outlet-6',   symbol: '🔲', label: '콘센트 (6구)',     w: 54, d: 20, color: '#EA580C', text: '#FFFFFF' },
  // 멀티탭 (2~6구)
  { type: 'multitap-2', symbol: '⚡', label: '멀티탭 (2구)',     w: 38, d: 16, color: '#FACC15', text: '#1E293B' },
  { type: 'multitap-3', symbol: '⚡', label: '멀티탭 (3구)',     w: 42, d: 16, color: '#FACC15', text: '#1E293B' },
  { type: 'multitap-4', symbol: '⚡', label: '멀티탭 (4구)',     w: 48, d: 16, color: '#FACC15', text: '#1E293B' },
  { type: 'multitap-5', symbol: '⚡', label: '멀티탭 (5구)',     w: 53, d: 17, color: '#FACC15', text: '#1E293B' },
  { type: 'multitap-6', symbol: '⚡', label: '멀티탭 (6구)',     w: 58, d: 18, color: '#FACC15', text: '#1E293B' },
  { type: 'multitap',   symbol: '⚡', label: '멀티탭 1개 필요',  w: 66, d: 22, color: '#FEF08A', text: '#854D0E' },
  // 통신 / 설비 / 메모
  { type: 'tv-line',    symbol: '📺', label: 'TV선',             w: 36, d: 20, color: '#0284C7', text: '#FFFFFF' },
  { type: 'lan',        symbol: '🌐', label: '랜선',             w: 34, d: 20, color: '#16A34A', text: '#FFFFFF' },
  { type: 'boiler',     symbol: '🔥', label: '보일러',           w: 36, d: 20, color: '#475569', text: '#FFFFFF' },
  { type: 'intercom',   symbol: '📞', label: '인터폰',           w: 38, d: 20, color: '#334155', text: '#FFFFFF' },
  { type: 'light',      symbol: '💡', label: '전등',             w: 34, d: 20, color: '#DB2777', text: '#FFFFFF' },
  { type: 'memo',       symbol: '📝', label: '자유 메모',        w: 70, d: 24, color: '#1E293B', text: '#FFFFFF' },
];

window.DEFAULT_CATALOG = [
  // === 대형 가구 / 침실 / 거실 ===
  { id: 'f-bed',        name: '침대',           w: 165,   d: 215,  h: 0,    owner: '공용', category: 'owned',   shape: 'rect',   group: '대형 가구', note: '메인 침대' },
  { id: 'f-wardrobe',   name: '옷장',           w: 280,   d: 63,   h: 200,  owner: '공용', category: 'storage', shape: 'rect',   group: '대형 가구', note: 'H=200cm' },
  { id: 'f-kitchen',    name: '주방 수납장',    w: 231,   d: 62,   h: 210,  owner: '공용', category: 'storage', shape: 'rect',   group: '수납',      note: '상부장+하부장 (68/82/32/60cm)' },
  { id: 'f-warehouse',  name: '창고',           w: 157,   d: 50,   h: 200,  owner: '공용', category: 'storage', shape: 'rect',   group: '수납',      note: '1570T / 500T' },
  { id: 'f-kotatsu',    name: '코타츠',         w: 115,   d: 75,   h: 0,    owner: '름',   category: 'owned',   shape: 'rect',   group: '거실/식탁', note: '' },
  { id: 'f-tv',         name: '티비',           w: 139,   d: 15,   h: 0,    owner: '공용', category: 'owned',   shape: 'rect',   group: '가전',      note: '' },
  { id: 'f-roundtable', name: '원형 식탁',      w: 80,    d: 80,   h: 0,    owner: '형',   category: 'owned',   shape: 'circle', group: '거실/식탁', note: '지름 80cm' },
  { id: 'f-mattress',   name: '매트리스',       w: 110,   d: 200,  h: 0,    owner: '형',   category: 'owned',   shape: 'rect',   group: '대형 가구', note: '슈퍼싱글' },

  // === 대형 가전 ===
  { id: 'f-fridge',     name: '냉장고',         w: 91.2,  d: 92.3, h: 0,    owner: '공용', category: 'owned',   shape: 'rect',   group: '가전',      note: 'J827SS33' },
  { id: 'f-washer',     name: '세탁기',         w: 63.7,  d: 71,   h: 0,    owner: '공용', category: 'owned',   shape: 'rect',   group: '가전',      note: 'WA16N6790TV' },
  { id: 'f-dryer',      name: '건조기',         w: 70,    d: 80,   h: 0,    owner: '공용', category: 'owned',   shape: 'rect',   group: '가전',      note: 'DV14R8540KV' },
  { id: 'f-ac',         name: '에어컨',         w: 39,    d: 33.2, h: 0,    owner: '공용', category: 'owned',   shape: 'rect',   group: '가전',      note: 'FQ19P8DRAN' },
  { id: 'f-robovac',    name: '로봇 청소기',    w: 45,    d: 45,   h: 0,    owner: '공용', category: 'owned',   shape: 'rect',   group: '가전',      note: '' },
  { id: 'f-microwave',  name: '전자레인지',     w: 45,    d: 25,   h: 22,   owner: '형',   category: 'owned',   shape: 'rect',   group: '가전',      note: 'H=22cm (선반 위 배치 가능)' },
  { id: 'f-airpurif',   name: '공기청정기',     w: 24,    d: 35,   h: 0,    owner: '형',   category: 'owned',   shape: 'rect',   group: '가전',      note: '' },
  { id: 'f-dehum1',     name: '제습기 (형)',    w: 20,    d: 35,   h: 0,    owner: '형',   category: 'owned',   shape: 'rect',   group: '가전',      note: '' },
  { id: 'f-dehum2',     name: '제습기 (름)',    w: 20,    d: 35,   h: 0,    owner: '름',   category: 'owned',   shape: 'rect',   group: '가전',      note: '' },

  // === 책상 / 의자 / 작업실 ===
  { id: 'f-desk-h',     name: '컴퓨터 책상 (형)', w: 160, d: 60,   h: 0,    owner: '형',   category: 'owned',   shape: 'rect',   group: '책상/의자', note: '' },
  { id: 'f-desk-r',     name: '컴퓨터 책상 (름)', w: 120, d: 45,   h: 0,    owner: '름',   category: 'owned',   shape: 'rect',   group: '책상/의자', note: '' },
  { id: 'f-chair-c1',   name: '컴퓨터 의자 1',  w: 50,    d: 50,   h: 0,    owner: '형',   category: 'owned',   shape: 'rect',   group: '책상/의자', note: '' },
  { id: 'f-chair-c2',   name: '컴퓨터 의자 2',  w: 50,    d: 50,   h: 0,    owner: '름',   category: 'owned',   shape: 'rect',   group: '책상/의자', note: '' },
  { id: 'f-chair1',     name: '의자 1',         w: 38,    d: 38,   h: 0,    owner: '공용', category: 'owned',   shape: 'rect',   group: '책상/의자', note: '' },
  { id: 'f-chair2',     name: '의자 2',         w: 38,    d: 38,   h: 0,    owner: '공용', category: 'owned',   shape: 'rect',   group: '책상/의자', note: '' },
  { id: 'f-printer',    name: '프린터기',       w: 35,    d: 25,   h: 0,    owner: '공용', category: 'owned',   shape: 'rect',   group: '가전',      note: '' },

  // === 수납 가구 (수납 기능 있음) ===
  { id: 'f-drawer-r',   name: '서랍장 (름)',    w: 120,   d: 45.5, h: 76.5, owner: '름',   category: 'storage', shape: 'rect',   group: '수납',      note: 'H=76.5cm' },
  { id: 'f-shoe',       name: '신발장',         w: 102,   d: 35,   h: 0,    owner: '공용', category: 'storage', shape: 'rect',   group: '수납',      note: '' },
  { id: 'f-showcase',   name: '장식장',         w: 80,    d: 40,   h: 183,  owner: '공용', category: 'storage', shape: 'rect',   group: '수납',      note: '36x46x183 (도면 80x40)' },
  { id: 'f-shelf-h',    name: '선반 (형)',      w: 59.5,  d: 35.4, h: 147,  owner: '형',   category: 'owned',   shape: 'rect',   group: '수납',      note: '4단 철제선반' },
  { id: 'f-book-h',     name: '책장 1',         w: 40,    d: 28,   h: 0,    owner: '형',   category: 'owned',   shape: 'rect',   group: '수납',      note: '' },
  { id: 'f-book-r',     name: '책장 2',         w: 45,    d: 35,   h: 60,   owner: '름',   category: 'storage', shape: 'rect',   group: '수납',      note: '간식 수납 (H=60cm)' },
  { id: 'f-drawer1',    name: '서랍장 1',       w: 46,    d: 36,   h: 0,    owner: '공용', category: 'storage', shape: 'rect',   group: '수납',      note: '' },
  { id: 'f-drawer2',    name: '서랍장 2',       w: 42,    d: 42,   h: 0,    owner: '공용', category: 'storage', shape: 'rect',   group: '수납',      note: '' },
  { id: 'f-nightstand', name: '협탁 (형)',      w: 40,    d: 40,   h: 0,    owner: '형',   category: 'owned',   shape: 'rect',   group: '수납',      note: '' },
  { id: 'f-clothbox',   name: '옷 수납 박스',   w: 60,    d: 40,   h: 0,    owner: '형',   category: 'owned',   shape: 'rect',   group: '수납',      note: '' },
  { id: 'f-livingbox',  name: '리빙박스',       w: 50,    d: 35,   h: 0,    owner: '형',   category: 'owned',   shape: 'rect',   group: '수납',      note: '' },

  // === 취미 / 운동 / 기타 ===
  { id: 'f-piano',      name: '피아노',         w: 128,   d: 22,   h: 0,    owner: '공용', category: 'owned',   shape: 'rect',   group: '취미/기타', note: '' },
  { id: 'f-pullup',     name: '철봉',           w: 82,    d: 75,   h: 0,    owner: '공용', category: 'owned',   shape: 'rect',   group: '취미/기타', note: '' },
  { id: 'f-guitar1',    name: '기타 1',         w: 31,    d: 31,   h: 0,    owner: '공용', category: 'owned',   shape: 'rect',   group: '취미/기타', note: '' },
  { id: 'f-guitar2',    name: '기타 2',         w: 31,    d: 31,   h: 0,    owner: '공용', category: 'owned',   shape: 'rect',   group: '취미/기타', note: '' },
  { id: 'f-amp',        name: '앰프',           w: 33,    d: 19,   h: 0,    owner: '공용', category: 'owned',   shape: 'rect',   group: '취미/기타', note: '' },
  { id: 'f-goods',      name: '굿즈 선반',      w: 62,    d: 15,   h: 0,    owner: '름',   category: 'owned',   shape: 'rect',   group: '수납',      note: '' },
  { id: 'f-woodtop',    name: '원목 탁상',      w: 65,    d: 35,   h: 0,    owner: '름',   category: 'owned',   shape: 'rect',   group: '거실/식탁', note: '' },
  { id: 'f-mirror',     name: '전신거울',       w: 38.2,  d: 10,   h: 0,    owner: '공용', category: 'owned',   shape: 'rect',   group: '취미/기타', note: '' },
  { id: 'f-recycle',    name: '분리수거통',     w: 90,    d: 30,   h: 0,    owner: '공용', category: 'owned',   shape: 'rect',   group: '취미/기타', note: '' },
  { id: 'f-mat',        name: '발매트',         w: 60,    d: 40,   h: 0,    owner: '형',   category: 'owned',   shape: 'rect',   group: '취미/기타', note: '' },
  { id: 'f-stand',      name: '스탠드 조명',    w: 24,    d: 24,   h: 120,  owner: '공용', category: 'owned',   shape: 'circle', group: '취미/기타', note: '' },
  { id: 'f-moodlamp',   name: '무드등',         w: 40,    d: 20,   h: 40,   owner: '공용', category: 'owned',   shape: 'rect',   group: '취미/기타', note: '사각 무드등 조명' },
  { id: 'f-laundry1',   name: '빨래 바구니 1',  w: 38,    d: 38,   h: 55,   owner: '공용', category: 'owned',   shape: 'circle', group: '취미/기타', note: '원형 세탁물 바구니' },
  { id: 'f-laundry2',   name: '빨래 바구니 2',  w: 42,    d: 32,   h: 55,   owner: '공용', category: 'owned',   shape: 'rect',   group: '취미/기타', note: '세탁물 바구니' },
  { id: 'f-ironing',    name: '다림판',         w: 40,    d: 14.4, h: 0,    owner: '공용', category: 'owned',   shape: 'rect',   group: '물건',      note: '' },
  { id: 'f-carrier',    name: '캐리어 1',       w: 35,    d: 25,   h: 55,   owner: '공용', category: 'owned',   shape: 'rect',   group: '물건',      note: '25 x 35' },
  { id: 'f-minicar1',   name: '미니캐리어 1',   w: 35,    d: 20,   h: 45,   owner: '공용', category: 'owned',   shape: 'rect',   group: '물건',      note: '20 x 35' },
  { id: 'f-minicar2',   name: '미니캐리어 2',   w: 35,    d: 20,   h: 45,   owner: '공용', category: 'owned',   shape: 'rect',   group: '물건',      note: '20 x 35' },
  { id: 'f-radiator1',  name: '라디에이터 1',   w: 35,    d: 15,   h: 60,   owner: '공용', category: 'owned',   shape: 'rect',   group: '가전',      note: '35 x 15' },
  { id: 'f-radiator2',  name: '라디에이터 2',   w: 35,    d: 15,   h: 60,   owner: '공용', category: 'owned',   shape: 'rect',   group: '가전',      note: '35 x 15' },
  { id: 'f-massage',    name: '안마 매트',      w: 39.3,  d: 107.8,h: 15,   owner: '공용', category: 'owned',   shape: 'rect',   group: '물건',      note: '' },
  { id: 'f-fanbox',     name: '선풍기 박스',    w: 35,    d: 50,   h: 40,   owner: '공용', category: 'owned',   shape: 'rect',   group: '물건',      note: '' },
  { id: 'f-bidetbox',   name: '비데 박스',      w: 35,    d: 50,   h: 25,   owner: '공용', category: 'owned',   shape: 'rect',   group: '물건',      note: '' },
  { id: 'f-smallmon',   name: '소형 모니터',    w: 35,    d: 25,   h: 35,   owner: '공용', category: 'discard', shape: 'rect',   group: '가전',      note: '' },

  // === 버려도 될 것 (보류) ===
  { id: 'f-woodtable',  name: '원목 탁자',      w: 75,    d: 55,   h: 0,    owner: '형',   category: 'discard', shape: 'rect',   group: '거실/식탁', note: '버려도 될 것' },
  { id: 'f-smalldesk',  name: '소형 책상',      w: 60,    d: 40,   h: 0,    owner: '형',   category: 'discard', shape: 'rect',   group: '책상/의자', note: '버려도 될 것' },
  { id: 'f-monitor',    name: '모니터',         w: 104.6, d: 15,   h: 0,    owner: '공용', category: 'discard', shape: 'rect',   group: '가전',      note: '버려도 될 것' },

  // === 추가 조달 후보 (이사 시 고려) ===
  { id: 'f-buy-sofa',   name: '소파 (3~4인용)', w: 240,   d: 95,   h: 0,    owner: '공용', category: 'buy',     shape: 'rect',   group: '거실/식탁', note: '추가 조달 후보' },
  { id: 'f-buy-dining', name: '식탁 (4인용)',   w: 140,   d: 80,   h: 0,    owner: '공용', category: 'buy',     shape: 'rect',   group: '거실/식탁', note: '추가 조달 후보' },
  { id: 'f-buy-tvstand',name: '거실장 (TV장)',  w: 180,   d: 40,   h: 0,    owner: '공용', category: 'buy',     shape: 'rect',   group: '거실/식탁', note: '추가 조달 후보' },
  { id: 'f-buy-dress',  name: '화장대',         w: 100,   d: 45,   h: 0,    owner: '름',   category: 'buy',     shape: 'rect',   group: '대형 가구', note: '추가 조달 후보' },

  // === 물건 (도면에서 드래그로 자유 크기 조절) ===
  { id: 'f-obj-free',   name: '물건 (자유크기)', w: 50,   d: 40,   h: 30,   owner: '공용', category: 'item',      shape: 'rect',   group: '물건',      note: '모서리 드래그로 크기 조절' },
  { id: 'f-obj-box',    name: '짐 / 박스 영역',  w: 60,   d: 45,   h: 35,   owner: '공용', category: 'item',      shape: 'rect',   group: '물건',      note: '모서리 드래그로 크기 조절' },

  // === 구조물 (벽 / 창문 / 문 / 욕실 설비 — 가로 W=두께, 세로 D=길이 통일) ===
  { id: 'f-ext-wall',     name: '외벽',            w: 18,   d: 240,  h: 230,  owner: '공용', category: 'structure', shape: 'rect',   group: '구조물',    note: '실측 외벽 (두께 18cm)' },
  { id: 'f-inner-wall',   name: '내벽',            w: 5,    d: 200,  h: 230,  owner: '공용', category: 'structure', shape: 'rect',   group: '구조물',    note: '방 구분 내벽 (두께 5cm)' },
  { id: 'f-window',       name: '일반 창문',       w: 5,    d: 160,  h: 220,  owner: '공용', category: 'structure', shape: 'rect',   group: '구조물',    note: '허리 높이 일반 창문 (두께 5cm)' },
  { id: 'f-window-full',  name: '통창 (거실창)',   w: 5,    d: 260,  h: 230,  owner: '공용', category: 'structure', shape: 'rect',   group: '구조물',    note: '바닥~천장 전면 통창 (두께 5cm)' },
  { id: 'f-door-front',   name: '현관문',          w: 5,    d: 95,   h: 205,  owner: '공용', category: 'structure', shape: 'rect',   group: '구조물',    note: '철제 현관문 + 도어락 (두께 5cm)' },
  { id: 'f-door-panel',   name: '여닫이 문',       w: 5,    d: 85,   h: 195,  owner: '공용', category: 'structure', shape: 'rect',   group: '구조물',    note: '방문 / 화장실문 (두께 5cm)' },
  { id: 'f-door-sliding', name: '미닫이 문',       w: 5,    d: 160,  h: 210,  owner: '공용', category: 'structure', shape: 'rect',   group: '구조물',    note: '투명 유리 슬라이딩 도어 (두께 5cm)' },
  { id: 'f-door-arc',     name: '문 사각지대',     w: 85,   d: 85,   h: 5,    owner: '공용', category: 'structure', shape: 'arc',    group: '구조물',    note: '문 열림 반경 (바닥 표시)' },
  { id: 'f-bath-tub',     name: '욕조',            w: 145,  d: 70,   h: 52,   owner: '공용', category: 'structure', shape: 'rect',   group: '구조물',    note: '화장실 욕조' },
  { id: 'f-bath-sink',    name: '세면대',          w: 58,   d: 46,   h: 82,   owner: '공용', category: 'structure', shape: 'rect',   group: '구조물',    note: '화장실 세면대' },
  { id: 'f-bath-toilet',  name: '변기',            w: 40,   d: 65,   h: 78,   owner: '공용', category: 'structure', shape: 'rect',   group: '구조물',    note: '화장실 변기' },
];

// Default interior storage templates extracted from 가구 배치.pptx Slide 4
// Coordinates are in real-world cm relative to the cabinet's top-left (0, 0)
window.DEFAULT_STORAGE_TEMPLATES = {
  wardrobe: {
    viewType: '정면 (W × H)',
    widthCm: 280,
    heightCm: 200,
    depthCm: 63,
    compartments: [
      { id: 'c-w1', name: '옷 (수형)', x: 4, y: 8, w: 76, h: 118, depth: 56.5 },
      { id: 'c-w2', name: '레고 (수형)', x: 4, y: 132, w: 76, h: 18, depth: 36.5 },
      { id: 'c-w3', name: '안마기/돗자리/수영복/버너', x: 4, y: 154, w: 76, h: 18, depth: 36.5 },
      { id: 'c-w4', name: '가방 / 플라스틱 백', x: 4, y: 176, w: 76, h: 18, depth: 36.5 },
      { id: 'c-w5', name: '옷 (아름) 상단', x: 86, y: 4, w: 95, h: 95, depth: 56.5 },
      { id: 'c-w6', name: '옷 (아름) 하단', x: 86, y: 102, w: 95, h: 94, depth: 56.5 },
      { id: 'c-w7', name: '이불 (겨울)', x: 185, y: 4, w: 91, h: 29, depth: 56.5 },
      { id: 'c-w8', name: '겨울 옷 (수형 + 아름)', x: 185, y: 36, w: 91, h: 128, depth: 56.5 },
      { id: 'c-w9', name: '옷박스 칸', x: 185, y: 167, w: 91, h: 29, depth: 56.5 },
    ],
    boxes: [
      { id: 'b-w1', name: '수납함 1', x: 8, y: 106, w: 30, h: 18, depth: 30, color: '#FEF08A' },
      { id: 'b-w2', name: '수납함 2', x: 42, y: 106, w: 30, h: 18, depth: 30, color: '#FEF08A' },
      { id: 'b-w3', name: '수납함 3', x: 145, y: 82, w: 32, h: 15, depth: 30, color: '#FEF08A' },
      { id: 'b-w4', name: '4단 서랍장', x: 149, y: 108, w: 28, h: 86, depth: 40, color: '#FEF08A' },
      { id: 'b-w5', name: '옷 박스 4', x: 188, y: 169, w: 42, h: 25, depth: 40, color: '#FEF08A' },
      { id: 'b-w6', name: '옷 박스 5', x: 232, y: 169, w: 42, h: 25, depth: 40, color: '#FEF08A' },
    ]
  },
  drawer: {
    viewType: '정면 (W × H)',
    widthCm: 121,
    heightCm: 76.5,
    depthCm: 45.5,
    compartments: [
      { id: 'c-d1', name: '속옷 (아름)', x: 3, y: 4, w: 57, h: 21, depth: 40 },
      { id: 'c-d2', name: '속옷 (수형)', x: 61, y: 4, w: 57, h: 21, depth: 40 },
      { id: 'c-d3', name: '화장품 (좌)', x: 3, y: 28, w: 57, h: 21, depth: 40 },
      { id: 'c-d4', name: '화장품 (우)', x: 61, y: 28, w: 57, h: 21, depth: 40 },
      { id: 'c-d5', name: '약 (좌)', x: 3, y: 52, w: 57, h: 21, depth: 40 },
      { id: 'c-d6', name: '약 (우)', x: 61, y: 52, w: 57, h: 21, depth: 40 },
    ],
    boxes: [
      { id: 'b-d1', name: '양말박스', x: 62, y: 16, w: 12, h: 8, depth: 31, color: '#FEF08A' },
      { id: 'b-d2', name: '속옷박스2', x: 75, y: 16, w: 20, h: 8, depth: 22.5, color: '#FEF08A' },
      { id: 'b-d3', name: '속옷박스1', x: 96, y: 16, w: 20, h: 8, depth: 22.5, color: '#FEF08A' },
    ]
  },
  shelf: {
    viewType: '정면 (W × H)',
    widthCm: 60,
    heightCm: 147,
    depthCm: 35.4,
    compartments: [
      { id: 'c-s1', name: '1단 (상단)', x: 3, y: 5, w: 54, h: 32, depth: 35.4 },
      { id: 'c-s2', name: '2단', x: 3, y: 40, w: 54, h: 32, depth: 35.4 },
      { id: 'c-s3', name: '3단', x: 3, y: 75, w: 54, h: 32, depth: 35.4 },
      { id: 'c-s4', name: '4단 (하단)', x: 3, y: 110, w: 54, h: 32, depth: 35.4 },
    ],
    boxes: [
      { id: 'b-s1', name: '가스레인지 (아름)', x: 10, y: 12, w: 40, h: 22, depth: 30, color: '#FEF08A' },
      { id: 'b-s2', name: '가스레인지 (수형)', x: 10, y: 47, w: 40, h: 22, depth: 30, color: '#FEF08A' },
      { id: 'b-s3', name: '에어프라이기 ×2', x: 10, y: 82, w: 40, h: 22, depth: 30, color: '#FEF08A' },
    ]
  },
  bed: {
    viewType: '평면 하부수납 (W × D)',
    widthCm: 165,
    heightCm: 215,
    depthCm: 30,
    compartments: [
      { id: 'c-b1', name: '이불 (여름)', x: 15, y: 148, w: 44, h: 60, depth: 18 },
      { id: 'c-b2', name: '이불 (겨울)', x: 62, y: 148, w: 44, h: 60, depth: 18 },
      { id: 'c-b3', name: '베개, 수건', x: 109, y: 148, w: 44, h: 60, depth: 18 },
    ],
    boxes: []
  },
  warehouse: {
    viewType: '정면 (W × H)',
    widthCm: 157,
    heightCm: 200,
    depthCm: 50,
    compartments: [
      { id: 'c-wh1', name: '상단 선반 (계절 물품)', x: 4, y: 5, w: 149, h: 44, depth: 50 },
      { id: 'c-wh2', name: '중단 선반 (박스/소형가전)', x: 4, y: 53, w: 149, h: 46, depth: 50 },
      { id: 'c-wh3', name: '하단 선반 (캐리어/라디에이터)', x: 4, y: 103, w: 149, h: 46, depth: 50 },
      { id: 'c-wh4', name: '바닥 칸 (무거운 물건)', x: 4, y: 153, w: 149, h: 42, depth: 50 },
    ],
    boxes: []
  },
  kitchen: {
    viewType: '정면 상부장+하부장 (W × H)',
    widthCm: 231,
    heightCm: 210,
    depthCm: 62,
    compartments: [
      // 상부장 (3단)
      { id: 'c-k1',  name: '상부장 좌1 (Empty)',   x: 3,   y: 4,   w: 58, h: 22.5, depth: 28 },
      { id: 'c-k2',  name: '식기 (수형)',          x: 3,   y: 28,  w: 58, h: 22.5, depth: 28 },
      { id: 'c-k3',  name: '식기 (수형)',          x: 3,   y: 52,  w: 58, h: 22.5, depth: 28 },
      { id: 'c-k4',  name: '상부장 중1 (Empty)',   x: 63,  y: 4,   w: 76, h: 22.5, depth: 28 },
      { id: 'c-k5',  name: '식기 (아름)',          x: 63,  y: 28,  w: 76, h: 22.5, depth: 28 },
      { id: 'c-k6',  name: '식기 (아름)',          x: 63,  y: 52,  w: 76, h: 22.5, depth: 28 },
      { id: 'c-k7',  name: '상부장 우1 (Empty)',   x: 141, y: 4,   w: 48, h: 22.5, depth: 28 },
      { id: 'c-k8',  name: '식기 (기타)',          x: 141, y: 28,  w: 48, h: 22.5, depth: 28 },
      { id: 'c-k9',  name: '식기 (기타)',          x: 141, y: 52,  w: 48, h: 22.5, depth: 28 },
      { id: 'c-k10', name: 'Empty (?)',            x: 191, y: 4,   w: 37, h: 46,   depth: 28 },
      { id: 'c-k11', name: '환풍구',               x: 191, y: 52,  w: 37, h: 22.5, depth: 28 },
      // 하부장
      { id: 'c-k12', name: '하부장 좌상 (TBD)',    x: 3,   y: 128, w: 58, h: 35,   depth: 50 },
      { id: 'c-k13', name: '물병·쌀통·계란거치대', x: 3,   y: 165, w: 58, h: 39,   depth: 50 },
      { id: 'c-k14', name: '냄비·후라이팬·가마솥', x: 63,  y: 142, w: 82, h: 62,   depth: 50 },
      { id: 'c-k15', name: '수저·칼·국자',         x: 147, y: 142, w: 28, h: 12,   depth: 50 },
      { id: 'c-k16', name: '퐁퐁·키친타월',        x: 147, y: 156, w: 28, h: 48,   depth: 50 },
      { id: 'c-k17', name: '고무장갑·호일·비닐',   x: 177, y: 142, w: 51, h: 24,   depth: 50 },
      { id: 'c-k18', name: '설탕·소금·간장·조미료',x: 177, y: 168, w: 51, h: 36,   depth: 50 },
    ],
    boxes: [
      { id: 'b-k1', name: '탄산수·밥솥·전기포트', x: 3,   y: 96,  w: 36, h: 28, depth: 35, color: '#F1F5F9', opacity: 0.9 },
      { id: 'b-k2', name: '식기 건조대 (수형)',   x: 41,  y: 96,  w: 28, h: 28, depth: 35, color: '#F1F5F9', opacity: 0.9 },
      { id: 'b-k3', name: '가스레인지',           x: 177, y: 124, w: 51, h: 16, depth: 50, color: '#E2E8F0', opacity: 0.95 },
    ]
  }
};

