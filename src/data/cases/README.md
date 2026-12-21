# src/data/cases/ — 發布案件目錄（R3）

教師審閱機制（見根目錄 [`教師審閱機制設計.md`](../../../教師審閱機制設計.md)）發布的案件存放於此。

## 慣例

1. **案件檔**：每案一支 ESM 模組，檔名 `caseXXX.js`（XXX 為三位數案件號），具名匯出與案件 `id` 同名的物件（例：`export const case006 = {...}`）。結構嚴格遵循 [`../schema.md`](../schema.md)。
2. **註冊表**：發布後在 [`src/engine/case-registry.js`](../../engine/case-registry.js) 的 `CASE_REGISTRY` 新增條目（id、version、title、path、exportName、description）。path 為相對於專案根目錄的路徑。
3. **版本**：同一案件修改後重新發布時，案件檔版號遞增（存檔鍵含版本，見 `saveKeyFor`），註冊表條目同步更新 `version`。
4. **品質閘門**：發布前必須先通過 R0 驗證器（`src/engine/case-validator.js`）且無 error；警告可放行但應於審閱面板確認。所有機構、人名、文獻必為虛構。
5. **來源**：案件內容經教師於審閱面板（本機 `/review`）逐項核准／改寫／剔除後發布；未完成審閱決議（`allDecided`）不得發布。模型只產草稿，不直接發布。
6. 所有機構、人名、文獻皆為虛構；數據為教學情境設計。

## 目前案件

| id | 版本 | 標題 | 案件檔 |
|---|---|---|---|
| case001 | 1 | 被美化的成績 | `src/data/case001.js`（初版案件，尚未走發布管線） |
| case006 | 1 | 被美化營養午餐報告 | `src/data/cases/case006.js`（原 case002，依《遊戲內容場景配置.md》§7 重新編號；R3 多案件載入驗收用，已通過 R0 驗證器 0 error） |

> 編號規劃：case001–case005 依配置檔 §7 主線案件表（case002–case005 待製作），case006 為午餐案件（原 case002，重新編號避免與主線案件衝突）。見根目錄 [`場景與人物設計清單.md`](../../../場景與人物設計清單.md)。
