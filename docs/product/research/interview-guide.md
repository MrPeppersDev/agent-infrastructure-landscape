# User interviews: guide

How to run the five interviews in [`PRODUCT.md`](../PRODUCT.md#research-plan): who to talk to, what to ask, and how to turn notes into decisions. Each persona in `PRODUCT.md` is a hypothesis; these interviews confirm, change or drop them. Drafted 2026-12-02; not yet used.

## Goals

1. Learn how engineers actually choose and maintain an agent stack today: tools, sources, who decides, how often they revisit.
2. Find out which of our surfaces fits that workflow (site, CI check, MCP server, CLI), and which doesn't.
3. Test the value proposition: do citations and lifecycle events matter enough to change behaviour?
4. Hear what's missing or wrong, in their words.

Not a goal: selling the product, or asking people to predict what they would use.

## Who to recruit

| Group | Why | How to reach | Target |
|---|---|---|---|
| Vendors who submitted (Agentik, Mnemoverse, Sandscale, Agent Barn, Cafe Boon) | Only observed users; they also build agent stacks | Reply on their closed intake issue, which they already watch | 2 |
| People who starred the repository | Showed interest | Only through a public channel; don't cold-email from GitHub profiles | 1–2 |
| Engineers building agents at work, found through the data-story post | The core persona (P1, P2) | A line at the end of the post | 2–3 |

Five interviews total, 30 minutes each, by video or text chat, whichever the person prefers. Offer nothing in return beyond a mention in the changelog if they want one.

## Consent script (read at the start)

> Thanks for making time. I'm researching how people choose and keep track of the tools in their AI agent stacks, to improve an open catalog. This takes about 30 minutes. I'll take notes; I won't record unless you say it's OK. I'll only publish anonymous, summarised findings, never your name or company without asking first. You can skip any question or stop at any time. Is that OK?

## Questions

Ask about past behaviour, not hypotheticals. Follow the story; skip what doesn't apply.

**Context (5 minutes)**
1. What are you building that uses AI agents? Who's it for?
2. What does your stack look like today: model, framework, memory, retrieval, tools, evals?
3. Who on the team decides when a layer gets added or replaced?

**Choosing (10 minutes)**
4. Think of the last time you picked one of those layers. Walk me through it, from the moment you knew you needed one.
5. Where did you look? What did you trust, and what did you ignore? Why?
6. What made you confident enough to commit? What were you still unsure about?
7. Did you ever regret a pick? What happened?

**Keeping it current (10 minutes)**
8. How do you find out when something in your stack changes: a new version, a pricing change, an acquisition, a shutdown?
9. Tell me about a time a change in a dependency surprised you. When did you notice, and what did it cost?
10. Is anything in your CI or your coding agent's setup meant to catch that today?

**Our product (5 minutes, only at the end)**
11. Show one page that fits their story: a system page, `/check` with their stack, or the CI check's output. "What would you do with this?"
12. What's missing, wrong or confusing?
13. Is there anyone else we should talk to?

## Notes template

One file per interview in a private location, never committed: date, persona guess, stack, and then answers by question number. Note quotes word for word; mark your own interpretation separately with `[me]`.

## Synthesis

After the fifth interview:

1. List every observation as one line: what happened, who, which question.
2. Group the lines by theme. Count interviews per theme, not lines.
3. For each persona in `PRODUCT.md`: evidence for, evidence against, and a verdict (keep, change, merge or drop). Update its evidence column with "N of 5 interviews, YYYY-MM".
4. For each theme seen in at least 3 of 5 interviews, open an issue or a draft spec. Link it from the roadmap.
5. Publish an anonymous summary in this folder (`YYYY-MM-interviews-summary.md`).
