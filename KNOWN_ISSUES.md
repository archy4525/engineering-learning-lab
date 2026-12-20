# Known Issues & Honest Roadmap Limitations（已知限制與待補項目）

1. **內建 3D 設備皆為「教育示意模型」**：目前專案尚未匯入真實家電原廠拆解手冊與高精細 CAD/GLB 模型，因此桌機 PC、交流電風扇、二音路被動式音箱、電動玩具火車皆採通用工程原理建立之原創簡化程序化 Three.js 模型，並已於介面清楚標示「教育示意模型（按需載入）」。未來可隨時透過設備編輯器或 Google Drive API 匯入真實教材與 GLB/glTF 模型。
2. **規劃中設備與工具（誠實標示，未冒充可操作）**：
   - 3D 虛擬拆解尚未建置之 Phase 10 設備：吸塵器（已先於故障診斷案例 H 提供）、冰箱（已先於運作原理與案例 G 提供）、洗衣機、工業直流馬達、交流發電機、分離式冷氣機、電力變壓器、離心水泵、空氣壓縮機。
   - 虛擬工具箱中 4 項進階工具（六角扳手、Torx 星形起子、游標卡尺、3D 內嵌示波器）目前標示為「規劃中」且設為停用。
3. **Streamlit Community Cloud 整合架構**：React + FastAPI 前端無法直接改寫為純 Streamlit 原生元件而不破壞既有網站，因此採「獨立靜態前端 (`frontend/dist`) + 輕量 Streamlit 雲端入口 (`streamlit_app.py`, `requirements-streamlit.txt`)」架構；部署雲端時須於 Secrets 設定 `FRONTEND_URL`、`SUPABASE_URL`、`SUPABASE_KEY`（選配 `GOOGLE_DRIVE_API_KEY`）。
4. **前端 Bundle 提醒**：`vite build` 建置成功且 Three.js 已獨立拆分為懶載入 `Scene3D-*.js`（gzip ~252 KB）；主 bundle 含 Recharts + KaTeX，後續若需要更小首次載入體積可再對各頁面套用路由級 `React.lazy`。
