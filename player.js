// ============================================================
// 文件：player.js —— 首页音乐播放器（2026-12-23 状态机版）
// 修复：第 1 首实际是 MP4/M4A，改用同内容 .m4a 副本（原 .mp3 保留）原生播放；
//       错误可见 + 自动跳过；单次续播（generation token）；播放状态/按钮同步；
//       触摸进度 seeking 标记；Media Session 真实封面类型/尺寸/播放状态；
//       歌单 aria-modal/焦点/Esc/遮罩关闭/当前曲高亮；音量能力检测（iOS 只读）。
// ============================================================
let songs = ["music/所有③分熟的地球煎蛋.m4a","music/dw.mp3","music/Halzion.mp3","music/暧昧游戏.mp3"];
let covers = ["images/xiongzi.jpg","images/kg_1785435965413.webp","images/halzion.jpg","images/FLXE-001.jpg"];
let songNames = ["所有③分熟的地球煎蛋","LLABB、小野道ono - D.W.U","Halzion","暧昧游戏"];
// 第 1 首原始 .mp3 实际是 ISO BMFF/AAC 容器，已另存为同内容 .m4a 并改用原生流式播放；
// 原 .mp3 文件保留不动（旧 URL 仍可访问）。

let index = 0;
let singleLoop = false;
let state = "idle";              // idle | loading | playing | paused | ended | error
let generation = 0;              // 每次切歌/加载自增，过期异步结果直接丢弃
let loadSeq = 0;
let playRequested = false;
let seeking = false;
let errorCount = 0;
let blobUrl = null;
let lastFocused = null;
let volumeSupported = true;

let audio = new Audio();
audio.preload = "metadata";

let songName = document.getElementById("songName");
let cover = document.querySelector(".music-player img");
let playBtn = document.getElementById("playBtn");
let loopBtn = document.getElementById("loopBtn");
let progressBar = document.getElementById("progressBar");
let volumeBar = document.getElementById("volumeBar");
let prevBtn = document.getElementById("prevBtn");
let nextBtn = document.getElementById("nextBtn");
let playlistBtn = document.getElementById("playlistBtn");
let playlistClose = document.getElementById("playlistClose");

function getMsg(){
  let m = document.getElementById("playerMsg");
  if(!m){
    let box = document.querySelector(".music-player");
    if(!box) return null;
    m = document.createElement("p");
    m.id = "playerMsg";
    m.className = "mm-player-msg";
    m.setAttribute("role", "status");
    m.setAttribute("aria-live", "polite");
    m.hidden = true;
    (box.querySelector(".mm-player-body") || box).appendChild(m);
  }
  return m;
}
function setMsg(text, isError){
  let m = getMsg();
  if(!m) return;
  m.textContent = text || "";
  m.hidden = !text;
  m.classList.toggle("is-error", !!isError);
}
function setState(next){
  state = next;
  updatePlayButton();
  if("mediaSession" in navigator) {
    try { navigator.mediaSession.playbackState = next === "playing" ? "playing" : (next === "paused" || next === "ended" ? "paused" : "none"); } catch(e){}
  }
}
function updatePlayButton(){
  if(!playBtn) return;
  playBtn.textContent = state === "loading" ? "⏳" : (state === "playing" ? "⏸" : "▶");
  playBtn.setAttribute("aria-label", state === "playing" ? "暂停" : (state === "loading" ? "正在加载" : "播放"));
  playBtn.setAttribute("aria-busy", state === "loading" ? "true" : "false");
  playBtn.classList.toggle("is-loading", state === "loading");
}
function updateLoopUI(){
  if(!loopBtn) return;
  loopBtn.textContent = singleLoop ? "🔂" : "🔁";
  loopBtn.setAttribute("aria-pressed", singleLoop ? "true" : "false");
  loopBtn.setAttribute("aria-label", singleLoop ? "单曲循环：已开启" : "单曲循环：已关闭");
  loopBtn.title = singleLoop ? "单曲循环：已开启" : "单曲循环：已关闭";
}
function setMediaPosition(){
  if(!("mediaSession" in navigator) || !("setPositionState" in navigator.mediaSession)) return;
  if(Number.isFinite(audio.duration) && audio.duration > 0){
    try { navigator.mediaSession.setPositionState({ duration: audio.duration, playbackRate: audio.playbackRate || 1, position: Math.min(audio.currentTime || 0, audio.duration) }); } catch(e){}
  }
}
function updateMediaSession(dim){
  if(!("mediaSession" in navigator)) return;
  let src = covers[index];
  let type = /\.webp(\?|$)/i.test(src) ? "image/webp" : (/\.png(\?|$)/i.test(src) ? "image/png" : "image/jpeg");
  let sizes = dim || "512x512";
  navigator.mediaSession.metadata = new MediaMetadata({
    title: songNames[index], artist: "毛毛的网站", album: "个人音乐播放器",
    artwork: [{ src: src, sizes: sizes, type: type }]
  });
  setMediaPosition();
}
function updatePlaylistUI(){
  let list = document.getElementById("playlist");
  if(!list) return;
  Array.prototype.forEach.call(list.querySelectorAll("button"), function(b, i){
    let on = i === index;
    b.classList.toggle("is-current", on);
    if(on){ b.setAttribute("aria-current", "true"); } else { b.removeAttribute("aria-current"); }
  });
}
function createPlaylist(){
  let playlist = document.getElementById("playlist");
  if(!playlist) return;
  playlist.innerHTML = "";
  songs.forEach(function(song, i){
    let button = document.createElement("button");
    button.type = "button";
    button.textContent = (i + 1) + ". " + songNames[i];
    button.title = "播放：" + songNames[i];
    button.addEventListener("click", function(){
      index = i; errorCount = 0; loadSong(true); closePlaylist();
    });
    playlist.appendChild(button);
  });
  updatePlaylistUI();
}
function openPlaylist(){
  let w = document.getElementById("playlist-window"), mask = document.getElementById("playlist-mask");
  if(!w || !mask) return;
  lastFocused = document.activeElement;
  w.style.display = "block"; mask.style.display = "block";
  w.setAttribute("role", "dialog"); w.setAttribute("aria-modal", "true"); w.setAttribute("aria-label", "歌曲列表");
  updatePlaylistUI();
  let first = w.querySelector("#playlist button") || w.querySelector("button");
  if(first) first.focus();
}
function closePlaylist(){
  let w = document.getElementById("playlist-window"), mask = document.getElementById("playlist-mask");
  if(!w || !mask) return;
  w.style.display = "none"; mask.style.display = "none";
  if(lastFocused && typeof lastFocused.focus === "function") lastFocused.focus();
}
function togglePlaylist(){
  let w = document.getElementById("playlist-window");
  if(!w) return;
  if(w.style.display === "block") closePlaylist(); else openPlaylist();
}
function updateVolumeUI(){
  if(!volumeBar) return;
  let pct = Math.round(Number(volumeBar.value) * 100);
  if(isNaN(pct)) pct = 100;
  volumeBar.style.setProperty("--vol-pct", pct + "%");
  let box = volumeBar.parentNode, icon = box ? box.querySelector(".mm-vol-icon") : null;
  if(icon) icon.textContent = pct === 0 ? "🔇" : (pct < 50 ? "🔉" : "🔊");
  volumeBar.setAttribute("aria-valuetext", pct + "%");
}
function detectVolumeSupport(){
  if(!volumeBar) return;
  let v = audio.volume;
  try { audio.volume = 0.5; } catch(e){}
  volumeSupported = Math.abs(audio.volume - 0.5) < 0.01;
  try { audio.volume = v; } catch(e){}
  if(!volumeSupported){
    volumeBar.disabled = true; volumeBar.setAttribute("aria-disabled", "true");
    volumeBar.title = "此浏览器不允许网页调节音量（如 iOS Safari），请使用设备音量键";
    setMsg("当前浏览器不支持网页调节音量，请使用设备音量键。", false);
  }
  updateVolumeUI();
}
function applyVolume(){
  if(volumeBar && volumeSupported){
    let v = Number(volumeBar.value);
    try { audio.volume = Math.min(1, Math.max(0, isFinite(v) ? v : 1)); } catch(e){}
  }
}
function updateProgress(){
  if(!progressBar) return;
  if(!seeking && Number.isFinite(audio.duration) && audio.duration > 0){
    let pct = Math.min(100, Math.max(0, audio.currentTime / audio.duration * 100));
    if(isFinite(pct)) progressBar.value = pct;
  }
  let shown = Number(progressBar.value);
  progressBar.style.setProperty("--progress-pct", (isFinite(shown) ? Math.min(100, Math.max(0, shown)) : 0) + "%");
  setMediaPosition();
}
function showErrorAndSkip(err){
  if(state === "error") return;
  let name = songNames[index] || "音频";
  errorCount++;
  setState("error");
  if(volumeSupported) { /* 保持音量控件提示 */ }
  if(errorCount < songs.length){
    setMsg("《" + name + "》加载失败，正在尝试下一首…", true);
    window.setTimeout(function(){ if(state === "error") nextSong(true); }, 900);
  }else{
    setMsg("播放失败：《" + name + "》无法播放，请检查网络或音频文件后重试。", true);
  }
}
function attemptPlay(){
  if(state === "error"){ errorCount = 0; loadSong(true); return; }
  if(!audio.src){ playRequested = true; return; }
  setState("loading");
  let p;
  try { p = audio.play(); } catch(e){ showErrorAndSkip(e); return; }
  if(p && p.catch){
    p.catch(function(err){
      if(!err || err.name === "AbortError") return;
      if(state === "error") return;
      setState(audio.paused ? "paused" : "playing");
      setMsg("浏览器阻止了自动播放，请点击 ▶ 继续播放。", true);
    });
  }
}
async function resolveSource(tok){
  // 原生 URL 直连（.m4a 由服务器/GitHub Pages 按 audio/mp4 提供，可流式拖动，不再整文件 fetch）
  return songs[index];
}
async function loadSong(withPlay){
  let tok = ++generation;
  playRequested = !!withPlay;
  try { audio.pause(); audio.removeAttribute("src"); audio.load(); } catch(e){}
  setMsg("");
  if(songName) songName.textContent = songNames[index] || "";
  if(cover){ cover.src = covers[index]; cover.alt = "《" + (songNames[index] || "当前歌曲") + "》封面"; }
  if(progressBar){ progressBar.value = 0; progressBar.max = 100; progressBar.disabled = false; progressBar.style.setProperty("--progress-pct", "0%"); }
  setState("loading");
  updateMediaSession();
  let img = new Image();
  img.onload = function(){ if(tok === generation) updateMediaSession(img.naturalWidth + "x" + img.naturalHeight); };
  img.src = covers[index];
  updatePlaylistUI();
  let src;
  try { src = await resolveSource(tok); }
  catch(e){ if(tok === generation) showErrorAndSkip(e); return; }
  if(tok !== generation || !src) return;
  audio.src = src;
  applyVolume();
  audio.load();
  if(!withPlay) playRequested = false;
  if(withPlay || playRequested){ playRequested = false; attemptPlay(); }
}
function playPause(){
  if(state === "error"){ errorCount = 0; loadSong(true); return; }
  if(!audio.src){ loadSong(true); return; }
  if(audio.paused) attemptPlay(); else audio.pause();
}
function nextSong(autoPlay){
  let shouldPlay = autoPlay === true || !audio.paused || (state === "loading" && playRequested);
  index = (index + 1) % songs.length;
  loadSong(shouldPlay);
}
function prevSong(){
  let shouldPlay = !audio.paused || (state === "loading" && playRequested);
  index = (index - 1 + songs.length) % songs.length;
  loadSong(shouldPlay);
}
function toggleLoop(){
  singleLoop = !singleLoop;
  updateLoopUI();
  setMsg(singleLoop ? "已开启单曲循环。" : "已关闭单曲循环，播完自动切下一首。", false);
}
// ===== 音频事件（所有入口共用这套状态） =====
audio.addEventListener("playing", function(){ errorCount = 0; setState("playing"); setMsg(""); });
audio.addEventListener("play", function(){ if(state === "paused" || state === "ended") setState("loading"); });
audio.addEventListener("waiting", function(){ if(!audio.paused && state !== "error"){ setState("loading"); setMsg("缓冲中…", false); } });
audio.addEventListener("stalled", function(){ if(!audio.paused && state !== "error") setMsg("网络较慢，正在等待音频数据…", false); });
audio.addEventListener("canplay", function(){
  if(state === "loading" && audio.paused && !playRequested) setState("paused");
});
audio.addEventListener("pause", function(){ if(state !== "error" && state !== "ended") setState("paused"); });
audio.addEventListener("ended", function(){
  setState("ended");
  if(singleLoop){ audio.currentTime = 0; attemptPlay(); }
  else nextSong(true);
});
audio.addEventListener("timeupdate", updateProgress);
audio.addEventListener("loadedmetadata", function(){ updateProgress(); });
audio.addEventListener("error", function(){
  if(state === "error") return;
  if(!audio.getAttribute("src")) return; // 清空 src / load() 产生的空资源 error 不算播放失败
  showErrorAndSkip(audio.error);
});
if(progressBar){
  progressBar.addEventListener("input", function(){
    // 进度条始终可点：时长还没就绪时先更新视觉，能 seek 时立即跳转
    let v = Number(progressBar.value);
    progressBar.style.setProperty("--progress-pct", (isFinite(v) ? Math.min(100, Math.max(0, v)) : 0) + "%");
    if(Number.isFinite(audio.duration) && audio.duration > 0){
      seeking = true;
      try { audio.currentTime = Math.min(audio.duration, Math.max(0, v / 100 * audio.duration)); } catch(e){}
    }
    updateProgress();
  });
  progressBar.addEventListener("change", function(){ seeking = false; updateProgress(); });
  progressBar.addEventListener("pointerup", function(){ seeking = false; });
  progressBar.addEventListener("pointercancel", function(){ seeking = false; });
}
if(volumeBar){
  volumeBar.addEventListener("input", function(){
    if(!volumeSupported) return;
    applyVolume(); updateVolumeUI();
  });
  volumeBar.addEventListener("change", updateVolumeUI);
}
// ===== 按钮绑定（不用内联 onclick，慢网/脚本未加载时不会 ReferenceError） =====
if(playBtn) playBtn.addEventListener("click", playPause);
if(prevBtn) prevBtn.addEventListener("click", prevSong);
if(nextBtn) nextBtn.addEventListener("click", function(){ nextSong(false); });
if(loopBtn) loopBtn.addEventListener("click", toggleLoop);
if(playlistBtn) playlistBtn.addEventListener("click", togglePlaylist);
if(playlistClose) playlistClose.addEventListener("click", closePlaylist);
let maskEl = document.getElementById("playlist-mask");
if(maskEl) maskEl.addEventListener("click", closePlaylist);
document.addEventListener("keydown", function(e){
  let w = document.getElementById("playlist-window");
  if(!w || w.style.display !== "block") return;
  if(e.key === "Escape"){ e.preventDefault(); closePlaylist(); return; }
  if(e.key === "Tab"){
    let items = Array.prototype.slice.call(w.querySelectorAll("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])")).filter(function(el){ return !el.disabled && el.offsetParent !== null; });
    if(!items.length) return;
    let first = items[0], last = items[items.length - 1];
    if(e.shiftKey && document.activeElement === first){ e.preventDefault(); last.focus(); }
    else if(!e.shiftKey && document.activeElement === last){ e.preventDefault(); first.focus(); }
  }
});
// ===== Media Session =====
if("mediaSession" in navigator){
  try {
    navigator.mediaSession.setActionHandler("nexttrack", function(){ nextSong(true); });
    navigator.mediaSession.setActionHandler("previoustrack", prevSong);
    navigator.mediaSession.setActionHandler("play", function(){ attemptPlay(); });
    navigator.mediaSession.setActionHandler("pause", function(){ audio.pause(); });
    navigator.mediaSession.setActionHandler("seekbackward", function(d){ audio.currentTime = Math.max(0, audio.currentTime - ((d && d.seekOffset) || 10)); });
    navigator.mediaSession.setActionHandler("seekforward", function(d){ if(Number.isFinite(audio.duration)) audio.currentTime = Math.min(audio.duration, audio.currentTime + ((d && d.seekOffset) || 10)); });
    navigator.mediaSession.setActionHandler("seekto", function(d){ if(d && Number.isFinite(d.seekTime)) audio.currentTime = d.seekTime; });
  } catch(e){}
}
// ===== 初始化（不自动播放） =====
detectVolumeSupport();
updateLoopUI();
createPlaylist();
loadSong(false);
