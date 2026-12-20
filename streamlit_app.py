"""Lightweight Streamlit Community Cloud Portal for Engineering Learning Lab.

Design invariants:
- ZERO Whisper / PyTorch / OpenCV / heavy media packages loaded on Streamlit Cloud.
- Minimal RAM & CPU footprint; 3D runs client-side in the user's browser via Three.js.
- Integrates with the standalone static React build (FRONTEND_URL) without breaking local mode.
- Supports Local Analysis JSON import, Google Drive private asset references, and Supabase persistence.
"""
from __future__ import annotations

import json
import os
import re
import httpx
import streamlit as st
import streamlit.components.v1 as components

st.set_page_config(
    page_title="Engineering Learning Lab — 雲端輕量入口",
    page_icon="⚡",
    layout="wide",
)


def _cfg(key: str, default: str = "") -> str:
    """Safely read configuration from environment variables or Streamlit Cloud Secrets."""
    env_val = os.getenv(key)
    if env_val:
        return env_val
    try:
        if key in st.secrets:
            return str(st.secrets[key])
    except Exception:
        pass
    return default


APP_MODE = _cfg("APP_MODE", "cloud")
DEFAULT_FRONTEND = "http://localhost:5173" if APP_MODE == "local" else "https://archy4525.github.io/engineering-learning-lab/"
FRONTEND_URL = _cfg("FRONTEND_URL", DEFAULT_FRONTEND)
SUPABASE_URL = _cfg("SUPABASE_URL", "")
SUPABASE_KEY = _cfg("SUPABASE_KEY", "")
GDRIVE_API_KEY = _cfg("GOOGLE_DRIVE_API_KEY", "")

st.title("⚡ Engineering Learning Lab（工程互動學習實驗室）")
st.caption(f"執行模式：`{APP_MODE.upper()}` · 18 台 3D 電器與 3C 按需載入 · 雲端零 Whisper 低記憶體部署")

tab_app, tab_json, tab_drive, tab_supa = st.tabs([
    "🖥️ 啟動互動實驗室（18 台 3D 電器與 3C／電路／儀器）",
    "📥 匯入本機影片分析 JSON",
    "📁 Google Drive 私人教材與 3D 模型",
    "☁️ Supabase 永久儲存狀態",
])

with tab_app:
    st.info(
        "所有 18 台 3D 設備拆解（桌機、智慧型手機、筆電、遊戲手把、耳機盒、電風扇、音箱、吸塵器、電冰箱、洗衣機、吹風機、電鍋、微波爐、冷氣、直流馬達、變壓器、水泵、玩具火車）"
        "與 2D MNA 電路求解皆於使用者瀏覽器端執行，伺服器幾乎零負載。"
        "內建模型均標示為「教育示意模型（通用工程原理原創簡化模型）」，並保留匯入真實教材／GLB 模型能力。"
    )
    if FRONTEND_URL.startswith("http://localhost"):
        st.warning(
            "目前 FRONTEND_URL 指向本機 `http://localhost:5173`。若已部署至 Streamlit Community Cloud，"
            "請先將 `frontend/dist` 免費部署至 Cloudflare Pages / Vercel / GitHub Pages，再把網址填入 Streamlit Secrets 的 `FRONTEND_URL`。"
        )
    url_input = st.text_input(
        "靜態 React 前端網址（雲端填 Cloudflare Pages / Vercel / Netlify 網址；本機填 http://localhost:5173）",
        value=FRONTEND_URL,
    )
    url = url_input.strip() if url_input.strip().startswith(("http://", "https://")) else DEFAULT_FRONTEND
    col1, col2 = st.columns([1, 3])
    with col1:
        embed = st.checkbox("於此頁內嵌開啟（iframe）", value=True)
    with col2:
        st.link_button("🚀 新分頁全螢幕開啟完整 Engineering Learning Lab", url)
    if embed:
        if hasattr(st, "iframe"):
            st.iframe(url, height=780)
        else:
            components.iframe(url, height=780, scrolling=True)

with tab_json:
    st.subheader("本機分析完成後匯入輕量 JSON（絕不在雲端跑 Whisper）")
    st.write("請在本機 Windows 電腦執行影片轉錄與 AI 分析後，至「實作挑戰 → 匯出輕量 JSON」下載分析包，再於此處上傳：")
    up = st.file_uploader("選擇 engineering-lab-analysis.json", type=["json"])
    if up is not None:
        try:
            data = json.loads(up.getvalue().decode("utf-8"))
            st.success(
                f"解析成功！課程 {len(data.get('courses', []))} 筆 · "
                f"題庫 {len(data.get('questions', []))} 題 · "
                f"3D 任務 {len(data.get('missions', []))} 關 · "
                f"自訂設備 {len(data.get('custom_devices', []))} 台"
            )
            st.session_state["imported_bundle"] = data
            with st.expander("預覽匯入內容"):
                st.json({"courses": data.get("courses", [])[:5], "missions_count": len(data.get("missions", []))})
        except Exception as exc:
            st.error(f"JSON 格式錯誤：{exc}")

with tab_drive:
    st.subheader("Google Drive API 私人教材與 3D 模型（GLB / glTF / PDF）")
    st.write("大型教材、影片與真實 3D 模型絕不放入 GitHub，透過 Google Drive 私人連結按需載入。")
    st.metric("Google Drive API 設定狀態", "已設定" if bool(GDRIVE_API_KEY) else "未設定（請於 Streamlit Secrets 加入 GOOGLE_DRIVE_API_KEY）")
    drive_input = st.text_input("輸入 Google Drive 檔案／資料夾連結或 ID")
    if st.button("解析 Drive 資源") and drive_input.strip():
        m = re.search(r"(?:/d/|/folders/|id=)([A-Za-z0-9_-]{10,})", drive_input.strip())
        fid = m.group(1) if m else drive_input.strip()
        st.success(f"已取得資源 ID：`{fid}`（支援按需載入，不佔用 GitHub 容量與 Streamlit 永久磁碟）")

with tab_supa:
    st.subheader("Supabase 永久資料庫（不依賴 Streamlit 暫存磁碟）")
    supa_ok = bool(SUPABASE_URL and SUPABASE_KEY)
    st.metric("Supabase 連線狀態", "已設定" if supa_ok else "待設定（請於 Streamlit Secrets 設定 SUPABASE_URL 與 SUPABASE_KEY）")
    if supa_ok and st.button("測試 Supabase 連線"):
        try:
            r = httpx.get(
                f"{SUPABASE_URL.rstrip('/')}/rest/v1/",
                headers={"apikey": SUPABASE_KEY, "Authorization": f"Bearer {SUPABASE_KEY}"},
                timeout=8.0,
            )
            if r.status_code < 400:
                st.success(f"Supabase REST 連線正常（HTTP {r.status_code}）！")
            else:
                st.warning(f"Supabase 回應 HTTP {r.status_code}，請確認 URL 與 Key 權限。")
        except Exception as exc:
            st.error(f"連線失敗：{exc}")
    st.code(
        "# Streamlit Community Cloud -> App Settings -> Secrets（絕不提交至 GitHub）\n"
        'APP_MODE = "cloud"\n'
        'FRONTEND_URL = "https://your-static-frontend.pages.dev"\n'
        'SUPABASE_URL = "https://xxxx.supabase.co"\n'
        'SUPABASE_KEY = "your-anon-or-service-key"\n'
        'GOOGLE_DRIVE_API_KEY = "your-gdrive-key"\n',
        language="toml",
    )
