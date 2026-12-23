'use strict';
const $ = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const text = (id, value) => { document.getElementById(id).textContent = value; };
const number = n => String(n).padStart(2, '0');
const storageKey = 'speak30.v1';
let state = {version:1, day:1, short:false, done:{}, notes:{}};
let lessons, stages, toastTimer;

function toast(message) {
  text('toast', message);
  $('#toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('#toast').hidden = true; }, 3000);
}
function warn(message) {
  text('error', message);
  $('#error').hidden = false;
}
function parseBackup(raw) {
  const data = JSON.parse(raw);
  const validMap = (map, check) => map && typeof map === 'object' && !Array.isArray(map)
    && Object.entries(map).every(([k,v]) => /^([1-9]|[12]\d|30)$/.test(k) && check(v));
  if (data?.version !== 1 || !Number.isInteger(data.day) || data.day < 1 || data.day > 30
      || typeof data.short !== 'boolean' || !validMap(data.done, v => typeof v === 'boolean')
      || !validMap(data.notes, v => typeof v === 'string' && v.length <= 10000)) {
    throw new Error('Invalid backup');
  }
  return data;
}
function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    text('saved', '已保存在本机');
    return true;
  } catch {
    warn('浏览器未能保存进度。请先到「记录」导出备份，避免丢失。');
    text('saved', '未保存，请导出备份');
    return false;
  }
}
$('#backup').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(state)], {type:'application/json'}));
  a.download = `speak30-${new Date().toISOString().slice(0,10)}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};
$('#restore').onclick = () => $('#file').click();
$('#file').onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = '';
  try {
    if (file.size > 2000000) throw new Error('Too large');
    const data = parseBackup(await file.text());
    if (!confirm('这将替换当前设备的全部进度和笔记，是否继续？')) return;
    state = data;
    if (save()) toast('已恢复学习记录');
    openPage('me');
  } catch { toast('无法识别备份，请选择本应用导出的 JSON 文件'); }
};

const audio = $('#audio');
let track = 'listening';
let rate = 1;
const bars = Array.from({length:38}, (_, i) => {
  const bar = document.createElement('i');
  bar.style.height = `${10 + 30 * Math.abs(Math.sin(i * .37) * Math.cos(i*1.1))}px`;
  $('#wave').append(bar);
  return bar;
});
function updateProgress() {
  const seconds = track === 'listening' ? audio.currentTime : 0;
  const ratio = seconds / audio.duration || 0;
  $('#seek').value = ratio * 1000;
  bars.forEach((bar, i) => bar.classList.toggle('lit', i < ratio * bars.length));
  text('elapsed', `${Math.floor(seconds/60)}:${number(Math.floor(seconds%60))}`);
}
function setTrack(name) {
  audio.pause();
  track = name;
  audio.src = `./audio/${state.day}-${name}.wav`;
  audio.playbackRate = rate;
  updateProgress();
}
function updatePlaying() {
  const labels = {listening:'盲听', question:'提问', answer:'回答'};
  for (const button of all('[data-track]')) {
    const name = button.dataset.track;
    const active = track === name && !audio.paused;
    button.querySelector('use').setAttribute('href', active ? '#pause' : '#play');
    button.setAttribute('aria-label', (active?'暂停':'播放') + labels[name]);
  }
}
audio.ontimeupdate = updateProgress;
audio.onplay = audio.onpause = audio.onended = updatePlaying;
$('#seek').oninput = event => {
  if (track === 'listening' && Number.isFinite(audio.duration)) {
    audio.currentTime = event.target.value / 1000 * audio.duration;
  }
};
all('[data-track]').forEach(button => button.onclick = async () => {
  const name = button.dataset.track;
  if (name !== track) setTrack(name);
  if (!audio.paused) return audio.pause();
  try {
    audio.playbackRate = rate;
    await audio.play();
  } catch (err) {
    if (err.name !== 'AbortError') toast('未能播放，请到「记录」检查离线包');
  }
});
$('#speed').onclick = () => {
  rate = rate === 1 ? .8 : rate === .8 ? 1.2 : 1;
  audio.defaultPlaybackRate = audio.playbackRate = rate;
  text('speed', `${rate}×`);
};

function renderMode() {
  for (const button of all('[data-short]')) {
    button.setAttribute('aria-pressed', button.dataset.short === String(state.short));
  }
  (state.short ? [5,3,5,2] : [15,10,15,5]).forEach((t,i) => text(`t${i}`, `${t} 分钟`));
  text('shadow', `从原文挑 ${state.short ? 1 : 2} 句，听一句、停一下，模仿三次。再跟读下面的问题。`);
}
function renderDone() {
  const checked = !!state.done[state.day];
  $('#done').setAttribute('aria-pressed', checked);
  text('done', checked ? `第 ${state.day} 天已打卡 · 撤销` : `完成第 ${state.day} 天练习`);
  $('#advance').hidden = !checked;
  text('advance', state.day === 30 ? '查看总进度' : '练习下一天');
}
function renderDay() {
  const day = state.day;
  const stage = Math.floor((day-1)/7);
  const lesson = lessons[day-1];
  const test = day === 1 || day === 30;
  text('stage', `DAY ${number(day)}　${stages[stage][1]}`);
  for (const [id,value] of Object.entries(lesson)) text(id, value);
  text('prompt', `请扮演${stage === 3 || day === 29 ? '面试官':'同事'}，陪我练「${test ? '第一次见面':lesson.title}」。先用${day<=14 || test?'A1–A2 慢速英语说 3 句':'A2 英语说 4 句'}新的短文，包含${lesson.cues}，用虚构细节。不要翻译，等我复述。听到 Again 就重读。复述后用中文核对三点，给英文原文。听到 Let's talk 后每次用英语问一个短问题，等我回答，至少追问两次。我听不懂时请换简单的说法。最后听到 Finish 时用中文纠正最影响理解的一处，给我一次重说的机会。`);
  $('#baseline').hidden = day !== 30 || !state.notes[1];
  text('baseline', `第 1 天：${state.notes[1] || ''}`);
  $('#note').value = state.notes[day] || '';
  $('#prev').disabled = day === 1;
  $('#nextDay').disabled = day === 30;
  all('details').forEach(el => {el.open = false;});
  setTrack('listening');
  renderMode();
  renderDone();
}
function entry(day, title) {
  const button = document.createElement('button');
  button.className = 'entry';
  button.setAttribute('aria-current', String(day === state.day));
  button.innerHTML = `<span>${number(day)}</span><span></span><svg><use href="${state.done[day]?'#check':'#next'}"/></svg>`;
  button.children[1].textContent = title;
  button.onclick = () => chooseDay(day);
  return button;
}
function renderPlan() {
  const count = Object.values(state.done).filter(Boolean).length;
  text('total', `已完成 ${count} / 30 天`);
  $('#progress').value = count;
  text('resume', count === 30 ? '回顾课程' : '下一个未完成日');
  $('#weeks').replaceChildren();
  stages.forEach(([range, title, goal], index) => {
    const h = document.createElement('h2');
    h.textContent = `${range}　${title}`;
    const p = document.createElement('p');
    p.textContent = goal;
    $('#weeks').append(h, p);
    lessons.slice(index*7, index*7+7).forEach((lesson,i) => {
      $('#weeks').append(entry(index*7+i+1, lesson.title));
    });
  });
}
function renderJournal() {
  const journal = $('#journal');
  journal.replaceChildren();
  lessons.forEach(({title}, i) => {
    const note = state.notes[i+1];
    if (note?.trim()) journal.append(entry(i+1, `${title}\n${note}`));
  });
  if (!journal.childElementCount) text('journal', '在练习页写下第一条笔记后，会在这里按天汇总。');
}
function openPage(id) {
  audio.pause();
  all('section').forEach(section => {section.hidden = section.id !== id;});
  all('nav button').forEach(btn => btn.setAttribute('aria-current', String(btn.dataset.page===id)));
  if (id === 'practice') renderDay();
  if (id === 'plan') renderPlan();
  if (id === 'me') renderJournal();
  window.scrollTo(0,0);
}
function chooseDay(day) {
  state.day = day;
  save();
  openPage('practice');
}
$('#prev').onclick = () => chooseDay(state.day-1);
$('#nextDay').onclick = () => chooseDay(state.day+1);
$('#advance').onclick = () => state.day === 30 ? openPage('plan') : chooseDay(state.day+1);
$('#resume').onclick = () => chooseDay(lessons.findIndex((_,i) => !state.done[i+1])+1 || 1);
$('#done').onclick = () => {
  state.done[state.day] = !state.done[state.day];
  save();
  renderDone();
  if (Object.values(state.done).filter(Boolean).length === 30) toast('30 天全部完成！去记录页备份你的成果吧。');
};
$('#note').oninput = event => {
  state.notes[state.day] = event.target.value;
  save();
};
all('[data-short]').forEach(btn => btn.onclick = () => {
  state.short = btn.dataset.short === 'true';
  save();
  renderMode();
});
$('#copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('#prompt').textContent);
    toast('已复制，粘贴到语音助手即可');
  } catch { toast('请长按提示词，选择复制'); }
};

function cacheState(status, description, ready = false) {
  text('status', status);
  text('cacheInfo', description);
  $('#cache').classList.toggle('ready', ready);
}
async function prepare() {
  if (!navigator.serviceWorker || !window.isSecureContext) {
    return cacheState('需要 HTTPS', '请使用 HTTPS 地址打开，普通局域网 HTTP 和本地文件不能安装离线包。');
  }
  $('#retry').disabled = true;
  cacheState('正在准备离线包', '请保持页面打开，正在检查 30 天课程和 90 段英文合成语音。');
  let timer;
  try {
    const verify = async () => {
      const reg = await navigator.serviceWorker.register('./sw.js');
      if (!reg.active && reg.installing) {
        const worker = reg.installing;
        await new Promise((resolve,reject) => {
          worker.onstatechange = () => {
            if (worker.state === 'redundant') reject(new Error('Installation failed'));
            if (worker.state === 'activated') resolve();
          };
        });
      }
      const ready = await navigator.serviceWorker.ready;
      const channel = new MessageChannel();
      return new Promise(resolve => {
        channel.port1.onmessage = event => resolve(event.data);
        ready.active.postMessage('check',[channel.port2]);
      });
    };
    const ok = await Promise.race([verify(), new Promise(resolve => {timer=setTimeout(()=>resolve(false),120000);})]);
    if (!ok) throw new Error('Missing resources');
    cacheState('离线可用','已缓存 30 天课程和 90 段英文合成语音。离线也能播放、看原文、记笔记和打卡。AI 对话需另开联网应用。',true);
  } catch {
    cacheState('离线包未就绪','请确认网络和剩余空间，再重新检查。准备完成前不要断网。');
  } finally {
    clearTimeout(timer);
    $('#retry').disabled = false;
  }
}
$('#retry').onclick = prepare;
async function init() {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) state = parseBackup(raw);
  } catch { warn('无法读取上次记录，请检查浏览器存储或导入备份。'); }
  const response = await fetch('./lessons.json');
  ({lessons,stages} = await response.json());
  if (lessons.length !== 30) throw new Error('Incomplete course');
  all('[data-page]').forEach(button => button.onclick = () => openPage(button.dataset.page));
  $('nav').hidden = false;
  openPage('practice');
  prepare();
}
init().catch(() => {
  warn('未能读取课程。首次使用请联网打开 HTTPS 网址，不要直接打开本地文件。');
  text('status','加载失败');
});
