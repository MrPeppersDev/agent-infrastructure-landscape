# Price re-check, 2026-12-08

Every entry in `data/pricing/memory.json`, `vector.json` and `stack.json` (models, embeddings, metered services) was checked against its own `source` URL on 2026-12-08. Each distinct URL was fetched once; no web search was used. A value changed only when the vendor's page showed the new value. Entries whose page did not show the figure were left as they were.

Verified entries carry `"checked": "2026-12-08"`. The file-level `checked` dates did not move (2026-10-27 for memory and vector, 2026-10-29 for stack), because each file has at least one entry that could not be verified.

## Counts

| File | Unchanged | Changed | Not checked | Total |
|---|---|---|---|---|
| memory.json | 3 | 0 | 3 | 6 |
| vector.json | 5 | 0 | 1 | 6 |
| stack.json models | 18 | 1 | 5 | 24 |
| stack.json embeddings | 4 | 0 | 1 | 5 |
| stack.json metered | 17 | 3 | 6 | 26 |
| Total | 47 | 4 | 16 | 67 |

## Changed

| Entry | Field | Old | New | Words on the page | Source |
|---|---|---|---|---|---|
| Gemini 4 Argon | input / output per 1M tokens | 2 / 10 | 4 / 20 | Standard, paid tier: input "$4.00", output "$20.00" | https://aistudio.google.com/docs/pricing |
| E2B | `beyond` | Enterprise ($3,000/month minimum) | Enterprise ($2,000/month minimum) | "Enterprise starts at a $2,000 monthly commit." | https://e2b.dev/pricing |
| Browser Use Cloud | overage, USD per 60 minutes | 0.02 | 0.06 | "$0.06 per hour, billed by the minute, 1-minute minimum." Projects created before 13 November 2026 keep $0.02 an hour for US browsers. | https://browser-use.com/pricing |
| Cartesia Managed Agents | notes only | $0.03/min promotional through 2026-12-31 | "Previously $0.06 per minute", no end date stated | as quoted | https://www.cartesia.ai/pricing |

The first three were fetched a second time by a separate check the same day and matched.

Source URLs that moved (prices unchanged): Google, from `ai.google.dev/gemini-api/docs/pricing` to `aistudio.google.com/docs/pricing`; xAI, from `docs.x.ai/developers/pricing` to `docs.grok.com/developers/pricing`.

## Not checked (left as they were)

| Entry | Why |
|---|---|
| Mem0 | The page shows only Free and Custom plans, with no dollar prices. |
| Cognee | Plans were restructured: Standard "$0/month" with 100M tokens and "+ $0.10 per 1M tokens"; Premium "$99/month" and Business "$499/month" are new. |
| Letta / MemGPT | The Developer plan at $0.10 per active agent is not on the page. Free, Pro and the tool rate match. |
| Zilliz Cloud | The Serverless rate of $4 per 1M vCUs is not on the page. Free matches. |
| Mistral Medium 3.5 | Listed, but with no price on the page. |
| Amazon Nova Premier, Nova Micro | The Nova page has no per-token prices; the Bedrock price tables did not load. |
| Phi-4, Phi-4-mini | The rows show only "$-". |
| Jina embeddings | The source page lists no price; `jina.ai/pricing` returned 404. |
| LangSmith | Plan prices match; no overage rate is stated. |
| Portkey | The URL redirects to a Palo Alto Networks page with no Portkey prices. |
| Composio | Plans changed: Free at 10k calls; Standard at $18 per seat marked "Coming soon". The file's Pro $29 plan is not on the page. |
| Lakera Guard | The fetch returned no prices (the page needs JavaScript). |
| Browserless | The page leads with annual-billing prices; the file holds monthly prices. Included units and overage match. |
| Helicone | Pro $79 and Team $799 match; the graduated per-request tiers are not published as text. |

## Unchanged and verified

- memory.json: Zep & Graphiti, Supermemory, Honcho.
- vector.json: Pinecone, Turbopuffer, Weaviate Cloud, Qdrant Cloud, LanceDB Cloud.
- models: Fable 5.1, Haiku 5.5, gpt-6-astra, gpt-6-luna, Gemini 3.1 Flash-Lite, grok-4.7, grok-4.3, both DeepSeek rows, Ministral 3 3B, both Qwen rows, both Reka rows, both Together AI rows, both Fireworks AI rows.
- embeddings: text-embedding-3-small, voyage-4, voyage-4-lite, Mistral Embed.
- metered: Arize AX, Langfuse Cloud, Traceloop, both Splunk rows, AgentOps, Daytona, Modal, Browserbase, Hyperbrowser, Steel, Bland AI, Vapi, Retell AI, ElevenLabs Agents, LiveKit Cloud, Pipecat Cloud.

## For a human to look at

1. Mem0, Cognee, Composio and Letta changed their plan structures. Someone has to decide how to model the new plans; until then their estimates use the October figures.
2. Gemini 4 Argon is deprecated. The page says requests route to Gemini 4 Carbon at Carbon rates from 2026-12-15. The row should be swapped after that date.
3. Anthropic's page lists a newer flagship model than the one priced in the file; the priced one is still listed.
4. Splunk's page shows two span prices ("$100 per month per 1.2 million spans" and "$8.50 per 10k spans/month"). The file keeps the first.
5. ElevenLabs now shows "$0.080 per minute" for additional minutes on Free and Starter; the file's notes say those plans have none.

## Limits of this check

Pages were read through a fetch tool that summarises long pages. The Qwen, Google and AWS Bedrock pages were longer than one read. No page was read as raw HTML.
