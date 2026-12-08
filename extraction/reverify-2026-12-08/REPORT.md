# Lifecycle check of "stale" and "inactive" rows, 2026-12-08

20 systems were labelled stale or inactive only because their public repository went quiet, with no recorded cause. Each was checked on 2026-12-08 against primary sources (homepage, pricing page, repository, paper page) by fetching known URLs. Two web searches were used in total.

## Corrected (8)

| System | Was | Now | Deciding fact | Source |
|---|---|---|---|---|
| Bolt.new (StackBlitz) | stale | active | Paid plans on the pricing page; only the open-source repo is quiet | https://bolt.new/pricing |
| Bolt.new (StackBlitz), harness listing | inactive (pivoted) | active | Same live product. The recorded cause was wrong: bolt.diy is a community fork, not a StackBlitz pivot. `decay_cause`, `decay_date` and `decay_evidence` were cleared by hand | https://bolt.new/pricing |
| StackBlitz WebContainers | stale | active | Live commercial product; the public repo holds only the issue tracker and docs | https://webcontainers.io/ |
| Nomic Embed | stale | active | The weights are hosted on Hugging Face with no deprecation notice; the quiet repo is the separate Python client | https://huggingface.co/nomic-ai/nomic-embed-text-v1.5 |
| LoRA | stale | research code | Reference code for the paper; the README says LoRA is supported in Hugging Face PEFT | https://github.com/microsoft/LoRA |
| QLoRA | stale | research code | Paper code; the README says QLoRA is integrated into bitsandbytes, PEFT and transformers | https://github.com/artidoro/qlora |
| DPO | stale | research code | The repository is the authors' reference implementation of the paper | https://arxiv.org/abs/2305.18290 |
| Gaussian World Models | stale | research code | ICCV 2025 paper training code, released as work in progress | https://github.com/Gaussian-World-Model/gaussianwm |

How: `results.json` applied with `scripts/apply_reverify.py` (4 `gh` cells rewritten, 4 records given `decay_cause: research-complete`), plus the one manual edit noted above. `apply_reverify.py` now maps the `research-code` lifecycle to `research-complete`.

The research-code calls rest on the repository being a paper's reference code, not on an explicit "not maintained" statement. LoRA and QLoRA are widely used through other libraries, which the notes say.

## Label logic

`build_stack_index.py` marked any record stale when its `gh` cell showed a last commit 12 or more months old. That is wrong for a hosted product whose public repo is frozen or holds only issues. A `gh` cell that says the repo "does not track the product" is now exempt. Tested in `scripts/test_stack_index_lifecycle.py`.

## Checked and left as they were (10)

| System | Label | Fact | Source |
|---|---|---|---|
| Bonito | stale | Not archived; default branch quiet since 2025-02-28 | https://github.com/BatsResearch/bonito |
| Claude-CursorMemoryMCP | stale | Newest commit 2025-05-27 | https://github.com/Angleito/Claude-CursorMemoryMCP |
| mcp-memory (Puliczek) | stale | Newest commit 2025-04-24; no releases | https://github.com/Puliczek/mcp-memory |
| Memary | inactive | Newest default-branch commit 2024-10-18; no cause stated | https://github.com/kingjulio8238/Memary |
| OSRS-Bench | inactive | The repository returned 404 on 2026-12-08 | https://github.com/grahamannett/osrs-bench |
| RLHFlow | stale | Newest commit 2025-04-24 | https://github.com/RLHFlow/RLHF-Reward-Modeling |
| Sakana AI Scientist | stale | Newest commits 2025-12-19 are licence edits; right at the 12-month line | https://github.com/SakanaAI/AI-Scientist |
| Second-Me | stale | Newest commit 2025-09-19 | https://github.com/mindverse/Second-Me |
| smol developer | inactive | Newest commit 2023-09-25; smol.ai sells a different product | https://www.smol.ai/ |
| Stanford STORM | stale | Newest commit 2025-09-30; the demo still loads | https://github.com/stanford-oval/storm |

Commit dates were read from default branches only. Where they differ from the catalog's `gh` cell (Bonito, DPO), the cell was not changed.

## Not verified (2)

Heyday and Steamship: both sites returned HTTP 503 on 2026-12-08 and no shutdown notice was found. No change.

## For a human to look at

- OSRS-Bench's repository is gone. It may deserve "shut down" once a cause is known.
- smol developer's recorded evidence URL (`news.smol.ai`) now redirects elsewhere.
- Bolt.new has two records by design (memory and harness listings). They now agree.
