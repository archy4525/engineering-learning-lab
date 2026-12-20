# 題目盲審驗證提示詞（question_blind_validate）

請在不看原答案的情況下，獨立解出下列電機工程題目，回傳：
- `solved_answer`：你獨立算出的答案
- `reasoning`：簡短推導步驟
- `has_ambiguity`：題目是否有語意不清或條件不足（布林）
- 嚴格輸出 JSON，符合 `BlindValidateResponse` Pydantic 結構。
