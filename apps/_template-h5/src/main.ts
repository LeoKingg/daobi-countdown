import { bgm, sfx } from '@dy/shared-audio';
import { createWebPlatformBridge } from '@dy/shared-platform';
import { getDailySeedCode } from '@dy/shared-rng';

const platform = createWebPlatformBridge();
const app = document.getElementById('app')!;
const seed = getDailySeedCode();

app.innerHTML = `
  <main style="max-width:430px;margin:0 auto;padding:24px 16px;font-family:'PingFang SC','Microsoft YaHei',system-ui,sans-serif;text-align:center;">
    <h1>🎮 抖音小站新作品模板</h1>
    <p>今日挑战口令：<strong>#${seed}</strong></p>
    <p>已接入共享内核：shared-rng / shared-audio / shared-poster / shared-monetization / shared-platform</p>
    <button id="btn-play" style="padding:12px 24px;font-size:16px;font-weight:900;border:2.5px solid #1f1b18;border-radius:12px;background:#f59e0b;cursor:pointer;">
      点我测试音效 & BGM
    </button>
  </main>
`;

document.getElementById('btn-play')?.addEventListener('click', () => {
  sfx.playClick();
  bgm.setScene('milktea');
  bgm.start();
});

platform.onVisibilityChange((hidden) => {
  bgm.setPaused(hidden);
});
