// app.js
let currentTasks = [];
let selectedDate = '';
let tasksToCopy = []; 

document.addEventListener('DOMContentLoaded', () => {
    const datePicker = document.getElementById('date-picker');
    const now = new Date();
    
    // Set today's date
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    selectedDate = `${year}-${month}-${day}`;
    datePicker.value = selectedDate;

    const legacy = localStorage.getItem('timeTrackerTasks');
    if (legacy) {
        localStorage.setItem(`timeTrackerTasks_${selectedDate}`, legacy);
        localStorage.removeItem('timeTrackerTasks');
    }

    // 초기 데이터 로드
    loadTasks();
    
    // 항상 백그라운드에서 GitHub의 TimeTracker_data.json을 확인하여 연동(스마트 동기화)
    autoSyncFromJson();

    datePicker.addEventListener('change', (e) => {
        selectedDate = e.target.value;
        loadTasks();
        // 날짜 변경 시에도 항상 스마트 동기화
        autoSyncFromJson();
    });

    function shiftDate(deltaDays) {
        const parts = (selectedDate || datePicker.value).split('-').map(Number);
        if (parts.length !== 3) return;
        const d = new Date(parts[0], parts[1] - 1, parts[2] + deltaDays);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        selectedDate = `${y}-${m}-${day}`;
        datePicker.value = selectedDate;
        loadTasks();
        autoSyncFromJson();
    }

    const prevDateBtn = document.getElementById('prev-date-btn');
    const nextDateBtn = document.getElementById('next-date-btn');
    if (prevDateBtn) prevDateBtn.addEventListener('click', () => shiftDate(-1));
    if (nextDateBtn) nextDateBtn.addEventListener('click', () => shiftDate(1));

    document.getElementById('import-btn').addEventListener('click', importFromExcel);
    document.getElementById('load-json-btn').addEventListener('click', loadFromJson);
    document.getElementById('export-btn').addEventListener('click', exportToExcel);
    
    const mobileSyncCopyBtn = document.getElementById('mobile-sync-copy-btn');
    if (mobileSyncCopyBtn) {
        mobileSyncCopyBtn.addEventListener('click', () => {
            const allData = {};
            for (let i = 0; i < localStorage.length; i++) {
                const key = localStorage.key(i);
                if (key.startsWith('timeTrackerTasks_')) {
                    const dateStr = key.replace('timeTrackerTasks_', '');
                    try {
                        const tasks = JSON.parse(localStorage.getItem(key));
                        if (tasks && tasks.length > 0) {
                            allData[dateStr] = tasks;
                        }
                    } catch(e) {}
                }
            }
            
            if (Object.keys(allData).length === 0) {
                alert('복사할 데이터가 없습니다.');
                return;
            }

            const jsonText = JSON.stringify(allData);
            if (navigator.clipboard && window.isSecureContext) {
                navigator.clipboard.writeText(jsonText).then(() => {
                    alert('📱 모든 날짜의 모바일 데이터가 클립보드에 복사되었습니다!\nPC에서 "💻 PC 전체 붙여넣기" 버튼을 누르세요.');
                }).catch(err => {
                    fallbackCopyTextToClipboard(jsonText);
                });
            } else {
                fallbackCopyTextToClipboard(jsonText);
            }
        });
    }

    const mobileSyncPasteBtn = document.getElementById('mobile-sync-paste-btn');
    if (mobileSyncPasteBtn) {
        mobileSyncPasteBtn.addEventListener('click', () => {
            const text = prompt('모바일에서 복사한 전체 연동 코드(텍스트)를 여기에 붙여넣어주세요:');
            if (!text || text.trim() === '') return;

            try {
                const parsed = JSON.parse(text.trim());
                if (typeof parsed === 'object' && !Array.isArray(parsed)) {
                    let count = 0;
                    for (const [dateStr, tasks] of Object.entries(parsed)) {
                        if (Array.isArray(tasks)) {
                            localStorage.setItem(`timeTrackerTasks_${dateStr}`, JSON.stringify(tasks));
                            count++;
                        }
                    }
                    if (count > 0) {
                        loadTasks();
                        renderTasks();
                        if (typeof autoSaveToServer === 'function') {
                            autoSaveToServer(); // PC 로컬 서버로 즉시 저장
                        }
                        alert(`총 ${count}일치의 모바일 데이터가 성공적으로 PC에 덮어씌워졌습니다!`);
                    } else {
                        alert('유효한 데이터가 없습니다.');
                    }
                } else {
                    alert('데이터 형식이 올바르지 않습니다.');
                }
            } catch(e) {
                console.error("JSON 파싱 실패", e);
                alert('데이터를 파싱할 수 없습니다. 올바른 전체 복사 코드를 붙여넣었는지 확인해주세요.');
            }
        });
    }

    // 지난날(오늘 이전) 중 시간 기록이 전혀 없는 항목 일괄 삭제
    const cleanupPastBtn = document.getElementById('cleanup-past-btn');
    if (cleanupPastBtn) {
        cleanupPastBtn.addEventListener('click', () => {
            const d = new Date();
            const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            const hasRecord = t => Boolean(t.startTime || t.endTime || t.duration);

            const plan = []; // { key, kept, removedCount }
            let totalRemove = 0;
            for (let i = 0; i < localStorage.length; i++) {
                const key = localStorage.key(i);
                if (!key || !key.startsWith('timeTrackerTasks_')) continue;
                const dateStr = key.replace('timeTrackerTasks_', '');
                if (dateStr >= today) continue; // 오늘 및 미래는 건드리지 않음
                try {
                    const tasks = JSON.parse(localStorage.getItem(key)) || [];
                    const kept = tasks.filter(hasRecord);
                    const removed = tasks.length - kept.length;
                    if (removed > 0) {
                        plan.push({ key, kept });
                        totalRemove += removed;
                    }
                } catch (e) {}
            }

            if (totalRemove === 0) {
                alert(`${today} 이전 날짜 중 정리할 미기록 항목이 없습니다.`);
                return;
            }
            if (!confirm(`${today} 이전 ${plan.length}개 날짜에서 시간 기록이 없는 항목 ${totalRemove}개를 삭제합니다.\n(시간이 기록된 항목은 그대로 유지됩니다)\n\n진행하시겠습니까?`)) return;

            plan.forEach(({ key, kept }) => {
                if (kept.length > 0) {
                    localStorage.setItem(key, JSON.stringify(kept));
                } else {
                    localStorage.removeItem(key);
                }
            });

            loadTasks();         // 현재 보고 있는 날짜 화면 갱신
            autoSaveToServer();  // 로컬 서버가 켜져 있으면 TimeTracker_data.json에도 반영
            alert(`미기록 항목 ${totalRemove}개를 삭제했습니다.`);
        });
    }

    const localSaveBtn = document.getElementById('local-save-btn');
    if (localSaveBtn) {
        localSaveBtn.addEventListener('click', async () => {
            const allData = {};
            for (let i = 0; i < localStorage.length; i++) {
                const key = localStorage.key(i);
                if (key.startsWith('timeTrackerTasks_')) {
                    const dateStr = key.replace('timeTrackerTasks_', '');
                    try {
                        const tasks = JSON.parse(localStorage.getItem(key));
                        if (tasks && tasks.length > 0) {
                            allData[dateStr] = tasks;
                        }
                    } catch(e) {}
                }
            }

            if (Object.keys(allData).length === 0) {
                alert('저장할 데이터가 없습니다.');
                return;
            }

            try {
                const res = await fetch('http://localhost:8000/save', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(allData, null, 4)
                });
                
                if (res.ok) {
                    alert('TimeTracker_data.json 파일에 성공적으로 덮어쓰기 저장되었습니다!');
                } else {
                    alert('저장에 실패했습니다. 자동저장 서버(시작_자동저장.bat)가 실행 중인지 확인해주세요.');
                }
            } catch(e) {
                alert('서버에 연결할 수 없습니다. 백그라운드에 "시작_자동저장.bat" 창이 켜져 있는지 확인해주세요.');
            }
        });
    }

    document.getElementById('download-json-btn').addEventListener('click', () => {
        const allData = {};
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key.startsWith('timeTrackerTasks_')) {
                const dateStr = key.replace('timeTrackerTasks_', '');
                try {
                    const tasks = JSON.parse(localStorage.getItem(key));
                    if (tasks && tasks.length > 0) {
                        allData[dateStr] = tasks;
                    }
                } catch(e) {}
            }
        }
        
        if (Object.keys(allData).length === 0) {
            alert('다운로드할 데이터가 없습니다.');
            return;
        }

        const dataStr = JSON.stringify(allData, null, 4);
        const blob = new Blob([dataStr], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        
        const a = document.createElement('a');
        a.href = url;
        a.download = 'TimeTracker_data.json';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    });

    document.getElementById('reset-btn').addEventListener('click', () => {
        if(confirm(`${selectedDate}의 모든 데이터를 초기화하시겠습니까?`)) {
            currentTasks = [];
            saveTasks();
            renderTasks();
            document.getElementById('excel-input').value = '';
        }
    });

    // 일괄 처리 버튼 이벤트 리스너
    document.getElementById('select-all-cb').addEventListener('change', (e) => {
        const isChecked = e.target.checked;
        currentTasks.forEach(t => {
            if(t.content !== '내용' || t.note !== '비고') {
                t.selected = isChecked;
            }
        });
        saveTasks();
        renderTasks();
    });

    document.getElementById('batch-copy-btn').addEventListener('click', () => {
        const selected = currentTasks.filter(t => t.selected);
        if (selected.length === 0) {
            alert('복사할 항목을 체크박스로 선택해주세요.');
            return;
        }
        tasksToCopy = selected; 
        showCopyModal();
    });

    document.getElementById('batch-delete-btn').addEventListener('click', () => {
        const selected = currentTasks.filter(t => t.selected);
        if (selected.length === 0) {
            alert('삭제할 항목을 체크박스로 선택해주세요.');
            return;
        }
        if (confirm(`선택한 ${selected.length}개의 항목을 정말 삭제하시겠습니까?`)) {
            currentTasks = currentTasks.filter(t => !t.selected);
            saveTasks();
            renderTasks();
        }
    });

    // 모달 이벤트 리스너
    document.getElementById('cancel-copy-btn').addEventListener('click', () => {
        document.getElementById('copy-modal').style.display = 'none';
    });

    document.getElementById('add-custom-date-btn').addEventListener('click', () => {
        const customDate = document.getElementById('custom-copy-date').value;
        if (customDate) {
            const checkboxes = document.getElementById('date-checkboxes');
            checkboxes.innerHTML += `
                <label class="date-checkbox-label">
                    <input type="checkbox" value="${customDate}" class="copy-date-cb" checked> ${customDate}
                </label>
            `;
            document.getElementById('custom-copy-date').value = '';
        }
    });

    document.getElementById('confirm-copy-btn').addEventListener('click', () => {
        const cbs = document.querySelectorAll('.copy-date-cb:checked');
        if (cbs.length === 0) {
            alert('복사할 날짜를 선택해주세요.');
            return;
        }
        
        cbs.forEach(cb => {
            const targetDate = cb.value;
            const targetKey = `timeTrackerTasks_${targetDate}`;
            let targetTasks = [];
            const saved = localStorage.getItem(targetKey);
            if (saved) {
                targetTasks = JSON.parse(saved);
            }
            
            tasksToCopy.forEach(task => {
                const newTask = {...task};
                newTask.startTime = '';
                newTask.endTime = '';
                newTask.duration = '';
                newTask.completed = false;
                newTask.selected = false; 
                
                targetTasks.push(newTask);
            });
            
            targetTasks.sort((a, b) => a.rowNumber - b.rowNumber);
            localStorage.setItem(targetKey, JSON.stringify(targetTasks));
        });
        
        alert('선택한 날짜로 복사되었습니다.');
        
        currentTasks.forEach(t => t.selected = false);
        saveTasks();
        renderTasks();
        
        document.getElementById('copy-modal').style.display = 'none';
    });
});

function loadTasks() {
    const saved = localStorage.getItem(`timeTrackerTasks_${selectedDate}`);
    if (saved) {
        currentTasks = JSON.parse(saved);
        
        let needsSave = false;
        currentTasks = currentTasks.filter(t => t.content || t.note || t.startTime || t.endTime);
        currentTasks.forEach((t, i) => {
            if (!t.rowNumber) {
                t.rowNumber = i + 1;
                needsSave = true;
            }
            if (t.selected === undefined) {
                t.selected = false;
            }
        });
        if (needsSave) saveTasks();
        
    } else {
        currentTasks = [];
    }
    
    currentTasks.sort((a, b) => a.rowNumber - b.rowNumber);
    renderTasks();
}

function saveTasks() {
    localStorage.setItem(`timeTrackerTasks_${selectedDate}`, JSON.stringify(currentTasks));
    autoSaveToServer();
}

async function autoSaveToServer() {
    const allData = {};
    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key.startsWith('timeTrackerTasks_')) {
            const dateStr = key.replace('timeTrackerTasks_', '');
            try {
                const tasks = JSON.parse(localStorage.getItem(key));
                if (tasks && tasks.length > 0) {
                    allData[dateStr] = tasks;
                }
            } catch(e) {}
        }
    }
    
    try {
        await fetch('http://localhost:8000/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(allData, null, 4)
        });
    } catch(e) {
        // 서버가 꺼져있을 때는 에러를 무시합니다.
    }
}

// 스마트 연동 로직 (앱 시작 시 또는 새 날짜 선택 시)
async function autoSyncFromJson() {
    try {
        // GitHub Pages의 강력한 캐시 방지를 위해 타임스탬프 추가
        const res = await fetch('TimeTracker_data.json?t=' + new Date().getTime());
        if (!res.ok) return;
        const data = await res.json();
        
        let loadedTasks = [];
        if (!Array.isArray(data)) {
            // TimeTracker_data.json이 객체 형태인 경우 (특정 날짜 지정)
            if (data[selectedDate]) {
                loadedTasks = data[selectedDate];
            } else {
                return;
            }
        } else {
            loadedTasks = data;
        }

        const loadedTasksStr = JSON.stringify(loadedTasks);
        const lastHash = localStorage.getItem(`syncHash_${selectedDate}`);

        // GitHub에 올라가 있는 JSON 내용이 이전에 동기화했던 내용과 '다를 때만' 덮어씁니다.
        // 즉, PC에서 새롭게 일정을 짜서 Github에 올렸을 때만 모바일이 알아서 업데이트하고,
        // 모바일에서 진행 중인 시간 기록은 새로고침해도 날아가지 않게 보호합니다.
        if (loadedTasksStr !== lastHash || currentTasks.length === 0) {
            localStorage.setItem(`syncHash_${selectedDate}`, loadedTasksStr);
            
            currentTasks = loadedTasks;
            
            currentTasks.forEach((t, i) => {
                if (!t.rowNumber) t.rowNumber = i + 1;
                if (t.selected === undefined) t.selected = false;
            });

            saveTasks();
            renderTasks();
            console.log(`[AutoSync] ${selectedDate} 데이터가 완벽하게 동기화되었습니다.`);
        }
    } catch (e) {
        console.error('Auto-sync JSON failed:', e);
    }
}

// 수동 연동 로직 (버튼 클릭 시 강제 덮어쓰기)
async function loadFromJson() {
    try {
        const res = await fetch('TimeTracker_data.json?t=' + new Date().getTime());
        if (!res.ok) throw new Error('네트워크 응답이 정상이 아닙니다.');
        const data = await res.json();
        
        let loadedTasks = [];
        if (!Array.isArray(data)) {
            if (data[selectedDate]) {
                loadedTasks = data[selectedDate];
            } else {
                alert(`TimeTracker_data.json에 [${selectedDate}] 날짜의 데이터가 없습니다.`);
                return;
            }
        } else {
            loadedTasks = data;
        }

        currentTasks = loadedTasks;
        
        currentTasks.forEach((t, i) => {
            if (!t.rowNumber) t.rowNumber = i + 1;
            t.selected = false;
        });

        localStorage.setItem(`syncHash_${selectedDate}`, JSON.stringify(loadedTasks));
        saveTasks();
        renderTasks();
        alert(`TimeTracker_data.json에서 ${selectedDate} 목록을 성공적으로 불러왔습니다!`);
    } catch (e) {
        console.error(e);
        alert('TimeTracker_data.json 파일을 불러오지 못했습니다. 파일이 존재하는지 확인해주세요.');
    }
}

// 소요시간 제외 체크박스 상태 저장 및 복원
document.addEventListener('DOMContentLoaded', () => {
    const cb = document.getElementById('exclude-duration-cb');
    if (cb) {
        cb.checked = localStorage.getItem('excludeDuration') === 'true';
        cb.addEventListener('change', (e) => {
            localStorage.setItem('excludeDuration', e.target.checked);
        });
    }
});

window.updateTime = function(index, field, value) {
    currentTasks[index][field] = value;
    
    if (currentTasks[index].startTime && currentTasks[index].endTime) {
        currentTasks[index].duration = calculateDuration(currentTasks[index].startTime, currentTasks[index].endTime);
        currentTasks[index].completed = true;
    } else {
        currentTasks[index].duration = '';
        currentTasks[index].completed = false;
    }
    
    saveTasks();
    renderTasks();
};

function importFromExcel() {
    const rawText = document.getElementById('excel-input').value;
    const trimmed = rawText.trim();
    if (!trimmed) {
        alert('엑셀 데이터를 입력칸에 붙여넣어주세요.');
        return;
    }

    // 모바일 동기화 코드(JSON) 확인
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
        try {
            const parsed = JSON.parse(trimmed);
            if (Array.isArray(parsed)) {
                currentTasks = parsed;
                saveTasks();
                renderTasks();
                alert('모바일 데이터가 성공적으로 덮어씌워졌습니다!');
                document.getElementById('excel-input').value = '';
                return;
            }
        } catch(e) {
            console.error("JSON 파싱 실패", e);
        }
    }

    const lines = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    const dateRegex = /(\d{4})[-./](\d{1,2})[-./](\d{1,2})/;

    // 다중 날짜(일주일치 등) 가로 블록 감지: 날짜 헤더 행이 있는지 먼저 확인
    const hasDateHeader = lines.some(line => {
        const cols = line.split('\t');
        return cols.some(c => dateRegex.test(c.trim()));
    });

    if (hasDateHeader) {
        const importedByDate = {};
        let activeBlocks = []; // [{ col, dateStr }]
        let dataRowIndex = 0;

        lines.forEach(line => {
            const cols = line.split('\t');

            // 1) 날짜 헤더 행 감지 (예: 2026-12-21(월) ... 2026-12-27(일))
            const foundBlocks = [];
            cols.forEach((cell, cIdx) => {
                const m = cell.trim().match(dateRegex);
                if (m) {
                    const y = m[1];
                    const mo = m[2].padStart(2, '0');
                    const d = m[3].padStart(2, '0');
                    foundBlocks.push({ col: cIdx, dateStr: `${y}-${mo}-${d}` });
                }
            });

            if (foundBlocks.length > 0) {
                activeBlocks = foundBlocks;
                dataRowIndex = 0;
                foundBlocks.forEach(b => {
                    if (!importedByDate[b.dateStr]) importedByDate[b.dateStr] = [];
                });
                return;
            }

            if (activeBlocks.length === 0) return;

            // 2) 컬럼 헤더 행 건너뛰기 ('내용', '비고', '시작 시간' 등)
            const isColHeaderRow = activeBlocks.some(b => {
                const c0 = (cols[b.col] || '').trim();
                const c1 = (cols[b.col + 1] || '').trim();
                return c0 === '내용' && c1 === '비고';
            });
            if (isColHeaderRow) return;

            // 3) 하단 요약 행 건너뛰기 ('평일' / '휴일' 합계 행)
            const isSummaryRow = activeBlocks.some(b => {
                const c0 = (cols[b.col] || '').trim();
                const c2 = (cols[b.col + 2] || '').trim();
                const c5 = (cols[b.col + 5] || '').trim();
                return (c0 === '평일' || c0 === '휴일') && !c2 && c5.includes('%');
            });
            if (isSummaryRow) return;

            // 완전히 빈 줄(끝부분 개행 등)은 건너뛰되, 엑셀 내부 빈 행(탭이 있거나 00:00이 있는 행)은 행 번호 유지
            if (line.trim() === '' && cols.length <= 1) return;

            dataRowIndex++;

            activeBlocks.forEach(b => {
                const content = (cols[b.col] || '').trim();
                const note = (cols[b.col + 1] || '').trim();
                const startTime = (cols[b.col + 2] || '').trim();
                const endTime = (cols[b.col + 3] || '').trim();
                let duration = (cols[b.col + 4] || '').trim();
                const compRaw = (cols[b.col + 5] || '').trim().toUpperCase();

                if (!content && !note && !startTime && !endTime) return;
                if ((content === '평일' || content === '휴일') && !startTime && !endTime) return;

                if (duration === '00:00' && !startTime && !endTime) duration = '';
                const isCompleted = compRaw === 'O' || compRaw === '0' || Boolean(startTime && endTime);

                importedByDate[b.dateStr].push({
                    rowNumber: dataRowIndex,
                    content,
                    note,
                    startTime,
                    endTime,
                    duration,
                    completed: isCompleted,
                    selected: false
                });
            });
        });

        const dateKeys = Object.keys(importedByDate).sort();
        let totalTasks = 0;
        let savedDays = 0;
        dateKeys.forEach(dateStr => {
            const tasks = importedByDate[dateStr];
            localStorage.setItem(`timeTrackerTasks_${dateStr}`, JSON.stringify(tasks));
            totalTasks += tasks.length;
            savedDays++;
        });

        if (savedDays > 0) {
            // 현재 선택된 날짜가 포함된 경우 그대로 유지, 아니면 가져온 첫 날짜로 이동
            if (!importedByDate[selectedDate]) {
                selectedDate = dateKeys[0];
                const datePicker = document.getElementById('date-picker');
                if (datePicker) datePicker.value = selectedDate;
            }
            loadTasks();
            autoSaveToServer();
            document.getElementById('excel-input').value = '';
            const rangeText = dateKeys.length > 1
                ? `${dateKeys[0]} ~ ${dateKeys[dateKeys.length - 1]}`
                : dateKeys[0];
            alert(`총 ${savedDays}일(${rangeText})의 ${totalTasks}개 항목을 각 날짜에 자동으로 저장했습니다!`);
            return;
        }
    }

    // 기존 단일 날짜 붙여넣기 (날짜 헤더가 없는 경우)
    currentTasks = [];
    let rowIdx = 0;

    lines.forEach(line => {
        const cols = line.split('\t');
        const c0 = (cols[0] || '').trim();
        const c1 = (cols[1] || '').trim();
        const c2 = (cols[2] || '').trim();
        const c3 = (cols[3] || '').trim();

        if (c0 === '내용' && c1 === '비고') return;
        if ((c0 === '평일' || c0 === '휴일') && !c2 && (cols[5] || '').includes('%')) return;

        rowIdx++;
        if (!c0 && !c1 && !c2 && !c3) return;

        let isCompleted = false;
        if (cols[5]) {
            const val = cols[5].trim().toUpperCase();
            if (val === 'O' || val === '0') isCompleted = true;
        }

        let duration = (cols[4] || '').trim();
        if (duration === '00:00' && !c2 && !c3) duration = '';

        currentTasks.push({
            rowNumber: rowIdx,
            content: c0,
            note: c1,
            startTime: c2,
            endTime: c3,
            duration,
            completed: isCompleted,
            selected: false
        });
    });

    saveTasks();
    renderTasks();
    document.getElementById('excel-input').value = '';
    alert(`${selectedDate} 목록을 성공적으로 가져왔습니다!`);
}

function escapeHtml(str) {
    if(!str) return '';
    return String(str).replace(/&/g, "&amp;")
                      .replace(/</g, "&lt;")
                      .replace(/>/g, "&gt;")
                      .replace(/"/g, "&quot;")
                      .replace(/'/g, "&#039;");
}

function renderTasks() {
    const listEl = document.getElementById('task-list');
    const emptyMsg = document.getElementById('empty-message');
    listEl.innerHTML = '';

    if (currentTasks.length > 0) {
        emptyMsg.style.display = 'none';
    } else {
        emptyMsg.style.display = 'block';
    }

    currentTasks.forEach((task, index) => {
        if (task.content === '내용' && task.note === '비고') return; 

        const isCompleted = task.completed || (task.startTime && task.endTime);
        const isInProgress = !isCompleted && Boolean(task.startTime) && !task.endTime;
        
        let statusClass = '';
        if (isCompleted) {
            statusClass = 'completed';
        } else if (isInProgress) {
            statusClass = 'in-progress';
        }

        const li = document.createElement('li');
        li.className = `task-item ${statusClass}`;
        
        li.innerHTML = `
            <div class="item-row item-row-top">
                <div class="task-text-inline">
                    <input type="checkbox" class="task-select-cb" ${task.selected ? 'checked' : ''} onchange="toggleTaskSelect(${index}, this.checked)" title="항목 선택">
                    <input type="number" class="edit-row" value="${task.rowNumber}" onchange="updateTask(${index}, 'rowNumber', this.value)" title="엑셀 행 번호">
                    <input type="text" class="edit-title" value="${escapeHtml(task.content)}" onchange="updateTask(${index}, 'content', this.value)" placeholder="제목 입력">
                    <input type="text" class="edit-note" value="${escapeHtml(task.note)}" onchange="updateTask(${index}, 'note', this.value)" placeholder="비고">
                </div>
                <div class="task-mini-actions">
                    <button class="btn-icon btn-excel-copy" onclick="exportSingleTaskToExcel(${index}, this)" title="이 항목만 엑셀용 복사">📤 엑셀복사</button>
                    <button class="btn-icon" onclick="openCopyModal(${index})" title="다른 날짜로 복사">🗓️ 날짜복사</button>
                    <button class="btn-icon" onclick="resetTime(${index})" title="시간 초기화">🔄 초기화</button>
                    <button class="btn-icon" onclick="copyItem(${index})" title="현재 날짜에 항목 복제">📋 복제</button>
                    <button class="btn-icon btn-icon-danger" onclick="deleteItem(${index})" title="항목 삭제">❌ 삭제</button>
                </div>
            </div>
            <div class="item-row item-row-bottom">
                <div class="task-times-inline">
                    <label class="time-chip"><span>시작</span><input type="time" class="edit-time" value="${task.startTime}" onchange="updateTime(${index}, 'startTime', this.value)" title="시작 시간 직접 수정"></label>
                    <label class="time-chip"><span>끝</span><input type="time" class="edit-time" value="${task.endTime}" onchange="updateTime(${index}, 'endTime', this.value)" title="마침 시간 직접 수정"></label>
                    <div class="duration-chip"><span>소요</span><span class="duration-text">${task.duration || (isInProgress ? '진행중' : '-')}</span></div>
                </div>
                <div class="task-main-actions">
                    <button class="btn-start" onclick="recordTime(${index}, 'start')">시작</button>
                    <button class="btn-end" onclick="recordTime(${index}, 'end')">마침</button>
                </div>
            </div>
        `;
        listEl.appendChild(li);
    });
    
    updateSelectAllCheckbox();
}

window.toggleTaskSelect = function(index, isChecked) {
    currentTasks[index].selected = isChecked;
    saveTasks();
    updateSelectAllCheckbox();
};

function updateSelectAllCheckbox() {
    const selectAllCb = document.getElementById('select-all-cb');
    const selectable = currentTasks.filter(t => !(t.content === '내용' && t.note === '비고'));
    if (selectable.length === 0) {
        selectAllCb.checked = false;
        return;
    }
    selectAllCb.checked = selectable.every(t => t.selected);
}

window.updateTask = function(index, field, value) {
    if (field === 'rowNumber') {
        currentTasks[index][field] = parseInt(value, 10) || 1;
        currentTasks.sort((a, b) => a.rowNumber - b.rowNumber);
    } else {
        currentTasks[index][field] = value;
    }
    saveTasks();
    if(field === 'rowNumber') renderTasks(); 
};

window.openCopyModal = function(index) {
    tasksToCopy = [currentTasks[index]];
    showCopyModal();
};

function showCopyModal() {
    const modal = document.getElementById('copy-modal');
    const checkboxes = document.getElementById('date-checkboxes');
    checkboxes.innerHTML = '';
    
    for(let i = 1; i <= 5; i++) {
        const d = new Date(selectedDate);
        d.setDate(d.getDate() + i);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        const dateStr = `${y}-${m}-${day}`;
        
        checkboxes.innerHTML += `
            <label class="date-checkbox-label">
                <input type="checkbox" value="${dateStr}" class="copy-date-cb"> ${dateStr}
            </label>
        `;
    }
    modal.style.display = 'flex';
}

window.recordTime = function(index, type) {
    const now = new Date();
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const timeString = `${hours}:${minutes}`;

    if (type === 'start') {
        currentTasks[index].startTime = timeString;
        currentTasks[index].completed = false;
        currentTasks[index].endTime = '';
        currentTasks[index].duration = '';
    } else if (type === 'end') {
        currentTasks[index].endTime = timeString;
        
        if (currentTasks[index].startTime) {
            currentTasks[index].duration = calculateDuration(currentTasks[index].startTime, timeString);
            currentTasks[index].completed = true;
        } else {
            alert("시작 시간을 먼저 기록해주세요.");
            return;
        }
    }
    
    saveTasks();
    renderTasks();
};

window.resetTime = function(index) {
    if(confirm('이 항목의 기록된 시간을 초기화하시겠습니까?')) {
        currentTasks[index].startTime = '';
        currentTasks[index].endTime = '';
        currentTasks[index].duration = '';
        currentTasks[index].completed = false;
        saveTasks();
        renderTasks();
    }
};

window.copyItem = function(index) {
    const task = currentTasks[index];
    const newTask = {...task};
    
    newTask.rowNumber = task.rowNumber + 1;
    
    currentTasks.forEach(t => {
        if(t.rowNumber > task.rowNumber) t.rowNumber++;
    });

    currentTasks.push(newTask);
    currentTasks.sort((a, b) => a.rowNumber - b.rowNumber);
    saveTasks();
    renderTasks();
};

window.deleteItem = function(index) {
    if(confirm('이 항목을 삭제하시겠습니까?')) {
        currentTasks.splice(index, 1);
        saveTasks();
        renderTasks();
    }
};

function calculateDuration(start, end) {
    const [startH, startM] = start.split(':').map(Number);
    const [endH, endM] = end.split(':').map(Number);
    
    const startTotal = startH * 60 + startM;
    let endTotal = endH * 60 + endM;
    
    if (endTotal < startTotal) {
        endTotal += 24 * 60; 
    }
    
    const diff = endTotal - startTotal;
    const diffH = String(Math.floor(diff / 60)).padStart(2, '0');
    const diffM = String(diff % 60).padStart(2, '0');
    
    return `${diffH}:${diffM}`;
}

window.exportSingleTaskToExcel = function(index, btn) {
    const task = currentTasks[index];
    if (!task) return;

    const cb = document.getElementById('exclude-duration-cb');
    const excludeDuration = cb && cb.checked;
    const completedMark = task.completed ? '0' : '';
    const text = excludeDuration
        ? `${task.content}\t${task.note}\t${task.startTime}\t${task.endTime}`
        : `${task.content}\t${task.note}\t${task.startTime}\t${task.endTime}\t${task.duration || ''}\t${completedMark}`;

    const showCopiedFeedback = () => {
        if (!btn) return;
        const orig = btn.textContent;
        btn.textContent = '✅ 복사됨';
        setTimeout(() => { btn.textContent = orig; }, 1200);
    };

    if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(showCopiedFeedback).catch(() => {
            fallbackCopyTextToClipboard(text, showCopiedFeedback);
        });
    } else {
        fallbackCopyTextToClipboard(text, showCopiedFeedback);
    }
};

function exportToExcel() {
    if (currentTasks.length === 0) {
        alert('내보낼 데이터가 없습니다.');
        return;
    }

    const cb = document.getElementById('exclude-duration-cb');
    const excludeDuration = cb && cb.checked;

    const maxRow = Math.max(...currentTasks.map(t => t.rowNumber));
    // 제외 체크 시 탭 3개(4열), 미체크 시 탭 5개(6열)
    let textLines = new Array(maxRow).fill(excludeDuration ? '\t\t\t' : '\t\t\t\t\t'); 

    currentTasks.forEach(task => {
        const completedMark = task.completed ? '0' : ''; 
        if (excludeDuration) {
            // 소요시간, 완료 열 탭을 아예 제거하여 엑셀 수식이 덮어씌워지지 않게 함
            textLines[task.rowNumber - 1] = `${task.content}\t${task.note}\t${task.startTime}\t${task.endTime}`;
        } else {
            textLines[task.rowNumber - 1] = `${task.content}\t${task.note}\t${task.startTime}\t${task.endTime}\t${task.duration || ''}\t${completedMark}`;
        }
    });

    const text = textLines.join('\n');

    if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(() => {
            alert(`${selectedDate} 결과가 클립보드에 복사되었습니다! 엑셀에 붙여넣기(Ctrl+V) 하세요.`);
        }).catch(err => {
            fallbackCopyTextToClipboard(text);
        });
    } else {
        fallbackCopyTextToClipboard(text);
    }
}

function fallbackCopyTextToClipboard(text, onSuccess) {
    const textarea = document.getElementById('excel-input');
    textarea.value = text;
    textarea.select();
    try {
        const successful = document.execCommand('copy');
        if (successful) {
            if (typeof onSuccess === 'function') {
                onSuccess();
            } else {
                alert(`${selectedDate} 결과가 복사되었습니다! 입력칸의 텍스트를 복사되었으니 엑셀에 붙여넣기 하세요.`);
            }
        } else {
            alert('클립보드 복사에 실패했습니다. 위 입력칸의 텍스트를 직접 복사하세요.');
        }
    } catch (err) {
        alert('클립보드 복사에 실패했습니다. 위 입력칸의 텍스트를 직접 복사하세요.');
    }
    textarea.value = ''; 
}
