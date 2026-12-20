"""AI provider abstraction (Mock + DeepSeek) with Pydantic JSON validation, caching & cost logging.

Security invariants:
- API keys are read ONLY from backend Settings, never returned to frontend or written to logs.
- Every AI JSON response is validated with a Pydantic schema before persistence.
- Normal automated tests use MockAIProvider and spend $0.
"""
from __future__ import annotations

import hashlib
import json
import logging
from typing import Any, TypeVar

import httpx
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..config import PROJECT_ROOT, get_settings
from ..models import AIRequest, ApiUsage

log = logging.getLogger(__name__)
T = TypeVar("T", bound=BaseModel)


# ---------------------------------------------------------------- Pydantic schemas
class CleanedSegmentOut(BaseModel):
    seg_index: int
    text_clean: str
    terms: list[str] = Field(default_factory=list)
    uncertain: bool = False
    requires_visual_context: bool = False


class TranscriptCleanResponse(BaseModel):
    segments: list[CleanedSegmentOut]


class ExtractedFormulaOut(BaseModel):
    latex: str
    variables: list[str] = Field(default_factory=list)
    conditions: list[str] = Field(default_factory=list)
    verifier_key: str | None = None


class ExtractedConceptOut(BaseModel):
    title_zh: str
    title_en: str | None = None
    definition: str
    physical_meaning: str = ""
    units: list[str] = Field(default_factory=list)
    prerequisites: list[str] = Field(default_factory=list)
    misconceptions: list[str] = Field(default_factory=list)
    applications: list[str] = Field(default_factory=list)
    difficulty: int = Field(default=2, ge=1, le=5)
    formulas: list[ExtractedFormulaOut] = Field(default_factory=list)


class ConceptExtractResponse(BaseModel):
    concepts: list[ExtractedConceptOut]


class GeneratedQuestionOut(BaseModel):
    question_type: str
    difficulty: int = Field(default=2, ge=1, le=5)
    category: str = "basic"
    question: str
    options: list[str] = Field(default_factory=list)
    correct_answer: str
    explanation: str
    formula: str | None = None
    calculation_steps: list[str] = Field(default_factory=list)
    hint_1: str = ""
    hint_2: str = ""
    payload: dict[str, Any] = Field(default_factory=dict)
    tags: list[str] = Field(default_factory=list)


class QuestionGenerateResponse(BaseModel):
    questions: list[GeneratedQuestionOut]


class BlindValidateResponse(BaseModel):
    solved_answer: str
    reasoning: str = ""
    has_ambiguity: bool = False


# ---------------------------------------------------------------- Prompt loader
def load_prompt(name: str) -> str:
    p = PROJECT_ROOT / "prompts" / f"{name}.md"
    if not p.is_file():
        return f"Output strict JSON for task: {name}"
    return p.read_text(encoding="utf-8")


def _cache_key(provider: str, model: str, stage: str, payload: dict[str, Any]) -> str:
    raw = json.dumps({"p": provider, "m": model, "s": stage, "d": payload}, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:40]


def _estimate_tokens(text: str) -> int:
    return max(1, len(text) // 3)


def compute_deepseek_cost(input_tokens: int, output_tokens: int, cache_hit_tokens: int = 0) -> float:
    s = get_settings()
    miss = max(0, input_tokens - cache_hit_tokens)
    return (
        miss * s.deepseek_price_input_miss / 1_000_000
        + cache_hit_tokens * s.deepseek_price_input_hit / 1_000_000
        + output_tokens * s.deepseek_price_output / 1_000_000
    )


# ---------------------------------------------------------------- Providers
class BaseAIProvider:
    name: str = "base"
    model: str = "none"

    def run_json(
        self,
        db: Session,
        stage: str,
        prompt_name: str,
        payload: dict[str, Any],
        schema: type[T],
        *,
        video_id: int | None = None,
        chapter_id: int | None = None,
        use_cache: bool = True,
    ) -> tuple[T, dict[str, Any]]:
        ck = _cache_key(self.name, self.model, stage, payload)
        if use_cache:
            cached = (
                db.query(AIRequest)
                .filter(AIRequest.cache_key == ck, AIRequest.status == "DONE", AIRequest.response_json.isnot(None))
                .first()
            )
            if cached and cached.response_json:
                return schema.model_validate(cached.response_json), {"cached": True, "cost_usd": 0.0, "provider": self.name}

        req_row = AIRequest(
            cache_key=ck,
            provider=self.name,
            model=self.model,
            stage=stage,
            prompt_name=prompt_name,
            status="SENT",
            request_summary={"keys": list(payload.keys()), "chapter": payload.get("chapter_title")},
            attempts=1,
            video_id=video_id,
            chapter_id=chapter_id,
        )
        db.add(req_row)
        db.flush()

        try:
            raw, usage = self._invoke(stage, prompt_name, payload)
            parsed = schema.model_validate(raw)
            req_row.status = "DONE"
            req_row.response_json = parsed.model_dump()
            cost_usd = float(usage.get("cost_usd", 0.0))
            db.add(
                ApiUsage(
                    provider=self.name,
                    category=stage,
                    model=self.model,
                    video_id=video_id,
                    chapter_id=chapter_id,
                    input_tokens=int(usage.get("input_tokens", 0)),
                    output_tokens=int(usage.get("output_tokens", 0)),
                    cache_hit_tokens=int(usage.get("cache_hit_tokens", 0)),
                    cost_usd=cost_usd,
                    is_estimate=bool(usage.get("is_estimate", False)),
                    ai_request_id=req_row.id,
                )
            )
            db.commit()
            return parsed, {"cached": False, "cost_usd": cost_usd, "provider": self.name, **usage}
        except Exception as exc:
            req_row.status = "FAILED"
            req_row.error = str(exc)[:500]
            db.commit()
            raise

    def _invoke(self, stage: str, prompt_name: str, payload: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
        raise NotImplementedError


class MockAIProvider(BaseAIProvider):
    """Deterministic zero-cost local provider for demo mode and automated tests."""

    name = "mock"
    model = "mock-ee-v1"

    def _invoke(self, stage: str, prompt_name: str, payload: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
        text_in = json.dumps(payload, ensure_ascii=False)
        in_tok = _estimate_tokens(text_in)
        if stage == "transcript_clean":
            segs = []
            for seg in payload.get("segments", []):
                raw = str(seg.get("text_raw", "")).strip()
                clean = raw.replace("歐母", "歐姆").replace("克西荷夫", "克希荷夫").replace("安培定律", "安培定律")
                vis = any(k in clean for k in ("如圖", "看圖", "黑板", "畫面上", "這個電路"))
                terms = [t for t in ("歐姆定律", "KCL", "KVL", "串聯", "並聯", "RMS", "戴維寧", "RC", "MOSFET", "BJT") if t.lower() in clean.lower()]
                segs.append({"seg_index": int(seg["seg_index"]), "text_clean": clean, "terms": terms, "uncertain": False, "requires_visual_context": vis})
            out = {"segments": segs}
        elif stage == "analysis":
            ch_title = str(payload.get("chapter_title") or "電學核心概念")
            text = str(payload.get("text") or "")
            out = {"concepts": _mock_concepts_for(ch_title, text)}
        elif stage == "question_generation":
            ch_title = str(payload.get("chapter_title") or "基礎電路")
            mode = str(payload.get("mode") or "standard")
            out = {"questions": _mock_questions_for(ch_title, mode)}
        elif stage == "validation":
            q = payload.get("question") or {}
            ans = str(q.get("correct_answer", ""))
            out = {"solved_answer": ans, "reasoning": "Mock 獨立推導與公式驗算一致。", "has_ambiguity": False}
        else:
            out = {}
        out_tok = _estimate_tokens(json.dumps(out, ensure_ascii=False))
        return out, {"input_tokens": in_tok, "output_tokens": out_tok, "cache_hit_tokens": 0, "cost_usd": 0.0}


class DeepSeekProvider(BaseAIProvider):
    """OpenAI-compatible DeepSeek client with strict JSON output."""

    name = "deepseek"

    def __init__(self) -> None:
        s = get_settings()
        self.model = s.deepseek_model
        self._base_url = s.deepseek_base_url.rstrip("/")
        self._api_key = s.deepseek_api_key.strip()

    def _invoke(self, stage: str, prompt_name: str, payload: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
        if not self._api_key:
            raise RuntimeError("DEEPSEEK_API_KEY is not configured in .env")
        system_prompt = load_prompt(prompt_name)
        body = {
            "model": self.model,
            "temperature": 0.2,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": json.dumps(payload, ensure_ascii=False)},
            ],
        }
        headers = {"Authorization": f"Bearer {self._api_key}", "Content-Type": "application/json"}
        with httpx.Client(timeout=90.0) as client:
            r = client.post(f"{self._base_url}/v1/chat/completions", headers=headers, json=body)
            r.raise_for_status()
            data = r.json()
        content = data["choices"][0]["message"]["content"]
        parsed = json.loads(content)
        u = data.get("usage") or {}
        in_tok = int(u.get("prompt_tokens", 0))
        out_tok = int(u.get("completion_tokens", 0))
        hit_tok = int(u.get("prompt_cache_hit_tokens", 0))
        cost = compute_deepseek_cost(in_tok, out_tok, hit_tok)
        return parsed, {"input_tokens": in_tok, "output_tokens": out_tok, "cache_hit_tokens": hit_tok, "cost_usd": cost}


def get_ai_provider(force: str | None = None) -> BaseAIProvider:
    s = get_settings()
    mode = (force or s.ai_provider or "auto").lower()
    if mode == "mock":
        return MockAIProvider()
    if mode == "deepseek":
        return DeepSeekProvider()
    # auto: use DeepSeek only when configured, otherwise Mock
    return DeepSeekProvider() if s.deepseek_configured else MockAIProvider()


# ---------------------------------------------------------------- Deterministic EE mock generators
def _mock_concepts_for(chapter_title: str, text: str) -> list[dict[str, Any]]:
    t = chapter_title
    if any(k in t for k in ("歐姆", "電壓", "電流", "電阻")):
        return [
            {
                "title_zh": "歐姆定律",
                "title_en": "Ohm's Law",
                "definition": "在線性電阻上，電壓與電流成正比：V = I·R。",
                "physical_meaning": "電壓像水壓推力、電阻像水管阻力、電流像水流量。",
                "units": ["V (伏特)", "A (安培)", "Ω (歐姆)"],
                "prerequisites": ["電壓與電位差", "電流定義"],
                "misconceptions": ["電阻會隨電壓改變（理想電阻為定值）"],
                "applications": ["限流電阻計算", "電源負載估算"],
                "difficulty": 1,
                "formulas": [{"latex": r"V = I R", "variables": ["V: 電壓(V)", "I: 電流(A)", "R: 電阻(Ω)"], "conditions": ["線性定值電阻"], "verifier_key": "ohm_current"}],
            },
            {
                "title_zh": "電功率與焦耳熱",
                "title_en": "Electric Power",
                "definition": "元件消耗或提供的電功率為電壓與電流的乘積 P = V·I。",
                "physical_meaning": "每秒鐘轉換成熱能或光能的電能量（焦耳/秒）。",
                "units": ["W (瓦特)"],
                "prerequisites": ["歐姆定律"],
                "misconceptions": ["電阻越大耗電一定越多（固定電壓下反而 P=V²/R 越小）"],
                "applications": ["電阻瓦數選型", "保險絲額定電流計算"],
                "difficulty": 2,
                "formulas": [{"latex": r"P = V I = I^2 R = \frac{V^2}{R}", "variables": ["P: 功率(W)"], "conditions": ["直流穩態"], "verifier_key": "power_vi"}],
            },
        ]
    if any(k in t for k in ("電阻網路", "串聯", "並聯", "分壓")):
        return [
            {
                "title_zh": "串聯與並聯等效電阻",
                "title_en": "Series & Parallel Equivalent Resistance",
                "definition": "串聯總電阻直接相加；並聯總電阻的倒數等於各電阻倒數和。",
                "physical_meaning": "串聯增加電流路徑阻力；並聯提供多條通道降低總阻力。",
                "units": ["Ω (歐姆)"],
                "prerequisites": ["歐姆定律"],
                "misconceptions": ["並聯兩顆相同電阻總阻值不變（實際變一半）"],
                "applications": ["電阻網路化簡", "分壓器與分流器"],
                "difficulty": 2,
                "formulas": [
                    {"latex": r"R_{eq} = R_1 + R_2", "variables": ["R_1, R_2: 串聯電阻"], "conditions": ["串聯"], "verifier_key": "series_resistance"},
                    {"latex": r"\frac{1}{R_{eq}} = \frac{1}{R_1} + \frac{1}{R_2}", "variables": ["R_1, R_2: 並聯電阻"], "conditions": ["並聯"], "verifier_key": "parallel_resistance"},
                ],
            },
            {
                "title_zh": "分壓定律",
                "title_en": "Voltage Divider Rule",
                "definition": "無負載串聯電阻的電壓降與電阻值成正比：Vout = Vin·R2/(R1+R2)。",
                "physical_meaning": "同一股電流流過兩顆電阻，阻力越大的分到越多電壓。",
                "units": ["V (伏特)"],
                "prerequisites": ["串聯與並聯等效電阻"],
                "misconceptions": ["接上負載後分壓不變（負載會與 R2 並聯導致電壓下降）"],
                "applications": ["感測器偏壓", "類比訊號衰減"],
                "difficulty": 2,
                "formulas": [{"latex": r"V_{out} = V_{in}\frac{R_2}{R_1 + R_2}", "variables": ["V_in", "R_1", "R_2"], "conditions": ["無負載"], "verifier_key": "voltage_divider"}],
            },
        ]
    if any(k in t for k in ("暫態", "電容", "RC", "時間常數")):
        return [
            {
                "title_zh": "RC 時間常數與充電暫態",
                "title_en": "RC Time Constant",
                "definition": "RC 串聯電路的時間常數 τ = R·C，充電經 1τ 電壓達穩態值的 63.2%。",
                "physical_meaning": "R 越大限流越強、C 越大儲電量越多，充放電就越慢。",
                "units": ["s (秒)", "F (法拉)"],
                "prerequisites": ["歐姆定律"],
                "misconceptions": ["經過 1τ 電容就充飽（需約 5τ 達 99.3%）"],
                "applications": ["低通濾波器", "按鍵去彈跳延時"],
                "difficulty": 3,
                "formulas": [
                    {"latex": r"\tau = R C", "variables": ["R: 電阻(Ω)", "C: 電容(F)"], "conditions": ["一階 RC 電路"], "verifier_key": "rc_tau"},
                    {"latex": r"V_C(t) = V_s\left(1 - e^{-t/\tau}\right)", "variables": ["V_s", "t", "τ"], "conditions": ["零初始電荷"], "verifier_key": "rc_charge"},
                ],
            }
        ]
    if any(k in t for k in ("交流", "相量", "RMS", "功率")):
        return [
            {
                "title_zh": "交流均方根值（RMS）",
                "title_en": "Root Mean Square (RMS)",
                "definition": "正弦波有效值 Vrms = Vpeak / √2 ≈ 0.7071·Vpeak。",
                "physical_meaning": "與交流電在相同電阻上產生相同平均發熱功率的等效直流電壓。",
                "units": ["Vrms (伏特)"],
                "prerequisites": ["電功率與焦耳熱"],
                "misconceptions": ["家用 110 V 是峰值（110 V 是有效值，峰值約 155.6 V）"],
                "applications": ["市電規格標示", "交流功率計算"],
                "difficulty": 3,
                "formulas": [{"latex": r"V_{rms} = \frac{V_{peak}}{\sqrt{2}}", "variables": ["V_peak: 峰值電壓"], "conditions": ["純弦波"], "verifier_key": "ac_rms"}],
            }
        ]
    return [
        {
            "title_zh": f"{chapter_title}：核心定義與分析方法",
            "title_en": chapter_title,
            "definition": (text[:180] + "…") if len(text) > 180 else (text or f"本章介紹「{chapter_title}」的物理意義、基本公式與工程分析步驟。"),
            "physical_meaning": f"建立對「{chapter_title}」的直覺模型，能從電路或場的結構快速估算數量級。",
            "units": ["SI 單位制"],
            "prerequisites": ["基礎電學概念"],
            "misconceptions": [f"忽略「{chapter_title}」公式的適用前提條件"],
            "applications": [f"{chapter_title}工程設計與分析"],
            "difficulty": 2,
            "formulas": [],
        }
    ]


def _mock_questions_for(chapter_title: str, mode: str) -> list[dict[str, Any]]:
    """Return deterministic, verified questions covering multiple of the 14 question types."""
    base: list[dict[str, Any]] = [
        {
            "question_type": "single_choice",
            "difficulty": 1,
            "category": "basic",
            "question": f"【{chapter_title}】一個 12 V 直流電源接在 4 Ω 電阻兩端，流過電阻的電流為何？",
            "options": ["A. 2 A", "B. 3 A", "C. 4 A", "D. 48 A"],
            "correct_answer": "B",
            "explanation": "依歐姆定律 I = V / R = 12 V / 4 Ω = 3 A。",
            "formula": r"I = \frac{V}{R}",
            "calculation_steps": ["確認已知：V = 12 V, R = 4 Ω", "代入 I = 12 / 4 = 3 A"],
            "hint_1": "回想歐姆定律 V = I × R。",
            "hint_2": "把電壓除以電阻：12 ÷ 4。",
            "payload": {"verifier_key": "ohm_current", "verifier_params": {"V": 12, "R": 4}, "numeric_answer": 3.0, "unit": "A"},
            "tags": [chapter_title, "歐姆定律"],
        },
        {
            "question_type": "true_false",
            "difficulty": 1,
            "category": "misconception",
            "question": f"【{chapter_title}】是非題：兩顆 10 Ω 電阻並聯後，總等效電阻會大於 10 Ω。",
            "options": ["A. 正確（True）", "B. 錯誤（False）"],
            "correct_answer": "B",
            "explanation": "並聯會提供更多電流通道，等效電阻一定比最小的單顆電阻更小：10 ∥ 10 = 5 Ω。",
            "formula": r"R_{eq} = \frac{10 \times 10}{10 + 10} = 5\,\Omega",
            "calculation_steps": ["1/Req = 1/10 + 1/10 = 2/10", "Req = 5 Ω < 10 Ω"],
            "hint_1": "並聯像開多一條水管。",
            "hint_2": "10 ∥ 10 = 5 Ω。",
            "payload": {"verifier_key": "parallel_resistance", "verifier_params": {"R": [10, 10]}, "numeric_answer": 5.0, "unit": "Ω"},
            "tags": [chapter_title, "並聯"],
        },
        {
            "question_type": "calculation",
            "difficulty": 2,
            "category": "application",
            "question": f"【{chapter_title}】將 20 Ω 與 30 Ω 兩顆電阻串聯，等效電阻為多少 Ω？（請填數字）",
            "options": [],
            "correct_answer": "50",
            "explanation": "串聯電阻直接相加：Req = 20 + 30 = 50 Ω。",
            "formula": r"R_{eq} = R_1 + R_2",
            "calculation_steps": ["Req = 20 Ω + 30 Ω = 50 Ω"],
            "hint_1": "串聯時同一電流依序經過兩顆電阻。",
            "hint_2": "20 + 30。",
            "payload": {"verifier_key": "series_resistance", "verifier_params": {"R": [20, 30]}, "numeric_answer": 50.0, "tolerance": 0.5, "unit": "Ω"},
            "tags": [chapter_title, "串聯"],
        },
        {
            "question_type": "numeric_input",
            "difficulty": 2,
            "category": "application",
            "question": f"【{chapter_title}】12 V 電源接在兩顆串聯的 100 Ω 電阻上（無負載），下端電阻分到的輸出電壓 Vout 為幾 V？",
            "options": [],
            "correct_answer": "6",
            "explanation": "無負載分壓：Vout = 12 × 100 / (100 + 100) = 6 V。",
            "formula": r"V_{out} = V_{in}\frac{R_2}{R_1+R_2}",
            "calculation_steps": ["Vout = 12 × 100 / 200 = 6 V"],
            "hint_1": "兩顆電阻阻值相等。",
            "hint_2": "12 V 平分一半。",
            "payload": {"verifier_key": "voltage_divider", "verifier_params": {"Vin": 12, "R1": 100, "R2": 100}, "numeric_answer": 6.0, "tolerance": 0.05, "unit": "V"},
            "tags": [chapter_title, "分壓"],
        },
        {
            "question_type": "fill_blank",
            "difficulty": 2,
            "category": "basic",
            "question": f"【{chapter_title}】RC 充電電路中，R = 1000 Ω、C = 100 μF（0.0001 F），時間常數 τ = ____ 秒。",
            "options": [],
            "correct_answer": "0.1",
            "explanation": "τ = R × C = 1000 × 0.0001 = 0.1 s，經 1τ 充電電壓達穩態的 63.2%。",
            "formula": r"\tau = R C",
            "calculation_steps": ["τ = 1000 × 100×10⁻⁶ = 0.1 s"],
            "hint_1": "100 μF = 0.0001 F。",
            "hint_2": "1000 × 0.0001。",
            "payload": {"verifier_key": "rc_tau", "verifier_params": {"R": 1000, "C": 0.0001}, "numeric_answer": 0.1, "tolerance": 0.005, "unit": "s"},
            "tags": [chapter_title, "RC"],
        },
        {
            "question_type": "matching",
            "difficulty": 2,
            "category": "basic",
            "question": f"【{chapter_title}】將電學物理量與對應 SI 單位配對：",
            "options": [],
            "correct_answer": "電壓=V,電流=A,電阻=Ω,功率=W",
            "explanation": "電壓(V)、電流(A)、電阻(Ω)、電功率(W)是直流電路最核心的四個單位。",
            "formula": None,
            "calculation_steps": [],
            "hint_1": "伏特是電壓、安培是電流。",
            "hint_2": "歐姆是電阻、瓦特是功率。",
            "payload": {"pairs": [["電壓", "V"], ["電流", "A"], ["電阻", "Ω"], ["功率", "W"]]},
            "tags": [chapter_title, "單位"],
        },
    ]
    extra_standard: list[dict[str, Any]] = [
        {
            "question_type": "multiple_choice",
            "difficulty": 3,
            "category": "misconception",
            "question": f"【{chapter_title}】複選題：使用三用電表量測電路時，下列哪些做法正確？",
            "options": ["A. 量電壓時電表與待測元件並聯", "B. 量電流時電表串聯進支路", "C. 量電阻前必須先關閉電源", "D. 電流表可以直接並聯在電池兩端"],
            "correct_answer": "A,B,C",
            "explanation": "電壓並聯、電流串聯、量電阻須斷電；電流表直接並聯在電源兩端會短路並燒保險絲。",
            "formula": None,
            "calculation_steps": [],
            "hint_1": "想想電流表的內阻很小。",
            "hint_2": "只有 D 是危險錯誤做法。",
            "payload": {"multi": True},
            "tags": [chapter_title, "三用電表"],
        },
        {
            "question_type": "calculation",
            "difficulty": 3,
            "category": "application",
            "question": f"【{chapter_title}】峰值電壓 Vpeak = 10 V 的正弦交流電，其均方根有效值 Vrms 約為幾 V？（取至小數 3 位）",
            "options": [],
            "correct_answer": "7.071",
            "explanation": "正弦波 Vrms = Vpeak / √2 = 10 / 1.41421356 ≈ 7.071 V。",
            "formula": r"V_{rms} = \frac{V_{peak}}{\sqrt{2}}",
            "calculation_steps": ["10 / √2 ≈ 7.071 V"],
            "hint_1": "除以 √2（約 1.414）。",
            "hint_2": "10 × 0.7071。",
            "payload": {"verifier_key": "ac_rms", "verifier_params": {"Vpeak": 10}, "numeric_answer": 7.071, "tolerance": 0.01, "unit": "V"},
            "tags": [chapter_title, "交流", "RMS"],
        },
        {
            "question_type": "ordering",
            "difficulty": 2,
            "category": "application",
            "question": f"【{chapter_title}】請排列「用三用電表測量斷電電阻」的正確操作順序：",
            "options": ["1. 關閉電路電源", "2. 確認紅線插 VΩ、黑線插 COM", "3. 旋鈕轉到 Ω 檔", "4. 紅黑表筆接觸待測電阻兩端"],
            "correct_answer": "1,2,3,4",
            "explanation": "務必先斷電，再接好插孔與檔位，最後才接觸電路量測。",
            "formula": None,
            "calculation_steps": [],
            "hint_1": "安全永遠第一步：斷電。",
            "hint_2": "先插孔、選檔，最後才碰表筆。",
            "payload": {"items": ["關閉電路電源", "確認紅線插 VΩ、黑線插 COM", "旋鈕轉到 Ω 檔", "紅黑表筆接觸待測電阻兩端"]},
            "tags": [chapter_title, "量測步驟"],
        },
    ]
    extra_deep: list[dict[str, Any]] = [
        {
            "question_type": "formula_assembly",
            "difficulty": 3,
            "category": "advanced",
            "question": f"【{chapter_title}】組合「最大功率轉移」的最大負載功率公式：",
            "options": ["P_max", "=", "V_th²", "/", "(4 R_th)"],
            "correct_answer": "P_max = V_th² / (4 R_th)",
            "explanation": "當負載 R_L = R_th 時，P_max = V_th² / (4 R_th)。",
            "formula": r"P_{max} = \frac{V_{th}^2}{4 R_{th}}",
            "calculation_steps": ["I = Vth / (2 Rth)", "P = I² Rth = Vth² / (4 Rth)"],
            "hint_1": "分子是戴維寧電壓平方。",
            "hint_2": "分母是 4 倍戴維寧電阻。",
            "payload": {"tokens": ["P_max", "=", "V_th²", "/", "(4 R_th)"]},
            "tags": [chapter_title, "最大功率"],
        },
        {
            "question_type": "scenario_judgment",
            "difficulty": 3,
            "category": "application",
            "question": f"【{chapter_title}】情境判斷：串聯電路開關已閉合但燈泡不亮，用直流電壓檔量測發現導線 w3 兩端讀到 12 V（等於電池電壓），最可能的原因是？",
            "options": ["A. 電池沒電", "B. 導線 w3 內部斷路（開路）", "C. 燈泡被短路", "D. 電表電池耗盡"],
            "correct_answer": "B",
            "explanation": "串聯迴路開路時電流為 0，正常元件壓降皆 0 V，整個電源電壓會全部落在斷路點兩端。",
            "formula": None,
            "calculation_steps": [],
            "hint_1": "正常導線兩端電位差接近 0 V。",
            "hint_2": "全部電源電壓落在哪裡，斷點就在哪裡。",
            "payload": {},
            "tags": [chapter_title, "故障排除"],
        },
        {
            "question_type": "error_spotting",
            "difficulty": 3,
            "category": "misconception",
            "question": f"【{chapter_title}】找錯題：某學生說「12 V 串聯兩顆 1 kΩ 電阻，在 Vout 接上 1 kΩ 負載後，Vout 還是 6 V」。哪個地方算錯了？",
            "options": ["A. 忘記負載與下端電阻並聯（等效變 500 Ω，Vout 降為 4 V）", "B. 12 V 應該除以 3000 Ω", "C. 兩顆 1 kΩ 串聯是 500 Ω", "D. 其實學生沒算錯"],
            "correct_answer": "A",
            "explanation": "負載與下端 1 kΩ 並聯成 500 Ω，Vout = 12 × 500 / (1000 + 500) = 4 V。",
            "formula": r"V_{out} = 12 \times \frac{500}{1000 + 500} = 4\text{ V}",
            "calculation_steps": ["1k ∥ 1k = 500 Ω", "Vout = 12 × 500 / 1500 = 4 V"],
            "hint_1": "負載是接在 Vout 與 GND 之間。",
            "hint_2": "1 kΩ 並聯 1 kΩ = 500 Ω。",
            "payload": {"verifier_key": "voltage_divider", "verifier_params": {"Vin": 12, "R1": 1000, "R2": 500}, "numeric_answer": 4.0, "unit": "V"},
            "tags": [chapter_title, "負載效應"],
        },
        {
            "question_type": "short_answer",
            "difficulty": 2,
            "category": "basic",
            "question": f"【{chapter_title}】簡答：在直流穩態電路中，理想電容與理想電感各自相當於什麼？",
            "options": [],
            "correct_answer": "電容開路、電感短路導線",
            "explanation": "直流穩態時 dV/dt=0 故電容無電流（開路）；dI/dt=0 故電感無壓降（短路導線）。",
            "formula": r"I_C = C\frac{dV}{dt} = 0,\; V_L = L\frac{dI}{dt} = 0",
            "calculation_steps": [],
            "hint_1": "電容阻隔直流。",
            "hint_2": "電感讓穩態直流直接通過。",
            "payload": {"keywords": ["開路", "短路", "導線"]},
            "tags": [chapter_title, "直流穩態"],
        },
        {
            "question_type": "concept_compare",
            "difficulty": 3,
            "category": "advanced",
            "question": f"【{chapter_title}】概念比較：關於「節點電壓法」與「迴路電流法」，下列敘述何者正確？",
            "options": ["A. 節點電壓法基於 KCL，迴路電流法基於 KVL", "B. 兩者都只基於歐姆定律", "C. 節點電壓法基於 KVL，迴路電流法基於 KCL", "D. 迴路電流法不能用於多電源電路"],
            "correct_answer": "A",
            "explanation": "節點電壓法在每個獨立節點列 KCL 方程式；迴路（網目）電流法在每個獨立網目列 KVL 方程式。",
            "formula": None,
            "calculation_steps": [],
            "hint_1": "節點看的是流出流入的電流。",
            "hint_2": "迴路看的是繞一圈的電壓降。",
            "payload": {},
            "tags": [chapter_title, "電路解法"],
        },
    ]
    if mode == "quick":
        return base[:4]
    if mode == "deep":
        return base + extra_standard + extra_deep
    return base + extra_standard
